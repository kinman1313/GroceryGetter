import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { env } from "@/lib/env";
import { newId, shortCode } from "@/lib/ids";
import { hashPassword, verifyPassword, passwordProblem } from "@/lib/auth/password";
import { PRO_TRIAL_DAYS, PRO_REFERRAL_DAYS, DAY_MS } from "@/lib/auth/access";
import { track } from "./events";
import { applyReferralReward, findReferrerByCode, uniqueReferralCode } from "./referrals";

export class UserError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const normalizeEmail = (e: string) => e.trim().toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Creates an account. When `guestId` is a guest session (someone who tried the app first), that guest is converted
 * in place instead: same household, pantry, plan and list, now with an email, a password and the Pro trial.
 * Joining a household by invite code starts a fresh account instead (the guest's own household is discarded).
 * A valid `referralCode` upgrades the welcome Pro pass to 2 months (60 days) and credits the referrer 2 months too.
 */
export async function signup(
  input: { email: string; password: string; name: string; inviteCode?: string | null; referralCode?: string | null; zip?: string | null },
  opts: { guestId?: string | null } = {},
): Promise<User> {
  const email = normalizeEmail(input.email);
  if (!EMAIL_RE.test(email)) throw new UserError(400, "Enter a valid email address.");
  const pw = passwordProblem(input.password);
  if (pw) throw new UserError(400, pw);
  const name = input.name.trim().slice(0, 60);
  if (!name) throw new UserError(400, "Tell us what to call you.");
  const db = await getDb();
  const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (exists) throw new UserError(409, "An account with that email already exists. Sign in instead.");
  const passwordHash = await hashPassword(input.password);
  const isAdmin = env.adminEmails.includes(email);
  const zip = input.zip && /^\d{5}$/.test(input.zip) ? input.zip : null;

  const referrer = await findReferrerByCode(input.referralCode);
  const [guest] = opts.guestId
    ? await db.select().from(schema.users).where(and(eq(schema.users.id, opts.guestId), eq(schema.users.isGuest, true))).limit(1)
    : [];
  const validReferrer = referrer && (!guest || referrer.id !== guest.id) ? referrer : null;
  const trialDays = validReferrer ? PRO_REFERRAL_DAYS : PRO_TRIAL_DAYS;
  const myReferralCode = await uniqueReferralCode();

  if (guest && !input.inviteCode && guest.householdId) {
    const trialEndsAt = isAdmin ? null : Date.now() + trialDays * DAY_MS;
    await db.transaction(async (tx) => {
      await tx
        .update(schema.users)
        .set({
          email,
          passwordHash,
          name,
          isGuest: false,
          role: isAdmin ? "admin" : "user",
          plan: isAdmin ? "pro" : "free",
          planSource: isAdmin ? "admin" : "none",
          trialEndsAt,
          referralCode: myReferralCode,
        })
        .where(eq(schema.users.id, guest.id));
      await tx.update(schema.households).set({ name: `${name.split(" ")[0]}'s household` }).where(eq(schema.households.id, guest.householdId!));
      if (zip) await tx.update(schema.profiles).set({ zip, updatedAt: Date.now() }).where(and(eq(schema.profiles.userId, guest.id), isNull(schema.profiles.zip)));
    });
    if (validReferrer) await applyReferralReward(validReferrer.id, guest.id, name);
    await track(guest.id, "guest.claimed", { trialDays: isAdmin ? 0 : trialDays, daysAsGuest: Math.max(0, Math.floor((Date.now() - guest.createdAt) / DAY_MS)) });
    await track(guest.id, "user.signup", { viaInvite: false, viaReferral: Boolean(validReferrer), trialDays: isAdmin ? 0 : trialDays, fromGuest: true });
    const [claimed] = await db.select().from(schema.users).where(eq(schema.users.id, guest.id));
    return claimed;
  }

  const userId = newId();
  let householdId: string;
  let joined = false;
  if (input.inviteCode) {
    const [h] = await db.select().from(schema.households).where(eq(schema.households.inviteCode, input.inviteCode.trim().toUpperCase())).limit(1);
    if (!h) throw new UserError(404, "That invite code is not valid.");
    householdId = h.id;
    joined = true;
  } else householdId = newId();

  await db.transaction(async (tx) => {
    await tx.insert(schema.users).values({
      id: userId,
      email,
      passwordHash,
      name,
      role: isAdmin ? "admin" : "user",
      plan: isAdmin ? "pro" : "free",
      planSource: isAdmin ? "admin" : "none",
      trialEndsAt: isAdmin ? null : Date.now() + trialDays * DAY_MS,
      householdId,
      referralCode: myReferralCode,
    });
    if (!joined) await tx.insert(schema.households).values({ id: householdId, name: `${name.split(" ")[0]}'s household`, inviteCode: await uniqueInviteCode(), ownerId: userId });
    await tx.insert(schema.householdMembers).values({ householdId, userId, role: joined ? "member" : "owner" });
    await tx.insert(schema.profiles).values({ userId, zip, updatedAt: Date.now() });
  });

  if (validReferrer) await applyReferralReward(validReferrer.id, userId, name);
  await track(userId, joined ? "household.joined" : "user.signup", { viaInvite: joined, viaReferral: Boolean(validReferrer), trialDays: isAdmin ? 0 : trialDays });
  if (guest) await deleteAccount(guest.id).catch((e) => console.error("[signup] could not discard guest", guest.id, e instanceof Error ? e.message : e));
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  return user;
}

export async function login(emailRaw: string, password: string): Promise<User> {
  const email = normalizeEmail(emailRaw);
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (!user || !(await verifyPassword(password, user.passwordHash))) throw new UserError(401, "Email or password is incorrect.");
  return user;
}

export async function changePassword(userId: string, current: string, next: string) {
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!user || !(await verifyPassword(current, user.passwordHash))) throw new UserError(401, "Current password is incorrect.");
  const pw = passwordProblem(next);
  if (pw) throw new UserError(400, pw);
  await db.update(schema.users).set({ passwordHash: await hashPassword(next) }).where(eq(schema.users.id, userId));
}

export async function deleteAccount(userId: string) {
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!user) return;
  await db.transaction(async (tx) => {
    if (user.householdId) {
      const members = await tx.select().from(schema.householdMembers).where(eq(schema.householdMembers.householdId, user.householdId));
      if (members.length <= 1) await tx.delete(schema.households).where(eq(schema.households.id, user.householdId));
      else {
        await tx.delete(schema.householdMembers).where(and(eq(schema.householdMembers.householdId, user.householdId), eq(schema.householdMembers.userId, userId)));
        const [h] = await tx.select().from(schema.households).where(eq(schema.households.id, user.householdId));
        if (h?.ownerId === userId) {
          const heir = members.find((m) => m.userId !== userId)!;
          await tx.update(schema.households).set({ ownerId: heir.userId }).where(eq(schema.households.id, h.id));
          await tx.update(schema.householdMembers).set({ role: "owner" }).where(and(eq(schema.householdMembers.householdId, h.id), eq(schema.householdMembers.userId, heir.userId)));
        }
      }
    }
    // events and affiliate_clicks carry a userId without a foreign key, so they are removed by hand.
    await tx.delete(schema.events).where(eq(schema.events.userId, userId));
    await tx.delete(schema.affiliateClicks).where(eq(schema.affiliateClicks.userId, userId));
    await tx.delete(schema.users).where(eq(schema.users.id, userId));
  });
}

export async function uniqueInviteCode(): Promise<string> {
  const db = await getDb();
  for (let i = 0; i < 10; i++) {
    const code = shortCode(6);
    const [hit] = await db.select({ id: schema.households.id }).from(schema.households).where(eq(schema.households.inviteCode, code)).limit(1);
    if (!hit) return code;
  }
  return shortCode(8);
}