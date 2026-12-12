import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { env } from "@/lib/env";
import { newId, shortCode } from "@/lib/ids";
import { hashPassword, verifyPassword, passwordProblem } from "@/lib/auth/password";
import { PRO_TRIAL_DAYS, DAY_MS } from "@/lib/auth/access";
import { track } from "./events";

export class UserError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const normalizeEmail = (e: string) => e.trim().toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function signup(input: { email: string; password: string; name: string; inviteCode?: string | null; zip?: string | null }): Promise<User> {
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
  const userId = newId();
  const isAdmin = env.adminEmails.includes(email);

  let householdId: string;
  let joined = false;
  if (input.inviteCode) {
    const [h] = await db.select().from(schema.households).where(eq(schema.households.inviteCode, input.inviteCode.trim().toUpperCase())).limit(1);
    if (!h) throw new UserError(404, "That invite code is not valid.");
    householdId = h.id;
    joined = true;
  } else householdId = newId();

  await db.transaction(async (tx) => {
    await tx.insert(schema.users).values({ id: userId, email, passwordHash, name, role: isAdmin ? "admin" : "user", plan: isAdmin ? "pro" : "free", planSource: isAdmin ? "admin" : "none", trialEndsAt: isAdmin ? null : Date.now() + PRO_TRIAL_DAYS * DAY_MS, householdId });
    if (!joined) await tx.insert(schema.households).values({ id: householdId, name: `${name.split(" ")[0]}'s household`, inviteCode: await uniqueInviteCode(), ownerId: userId });
    await tx.insert(schema.householdMembers).values({ householdId, userId, role: joined ? "member" : "owner" });
    await tx.insert(schema.profiles).values({ userId, zip: input.zip && /^\d{5}$/.test(input.zip) ? input.zip : null, updatedAt: Date.now() });
  });
  await track(userId, joined ? "household.joined" : "user.signup", { viaInvite: joined, trialDays: isAdmin ? 0 : PRO_TRIAL_DAYS });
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
