import { createHash } from "node:crypto";
import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { zipHasCurrentAds } from "@/lib/ingest/pipeline";
import { UserError, deleteAccount, uniqueInviteCode } from "./users";
import { track } from "./events";

/**
 * "Try it first": a visitor gets a real, working account with no sign-up, so every screen (pantry, plan, list)
 * behaves exactly as it does for a member. The row is a guest: its email is a placeholder nobody can sign in
 * with, saving and sharing are gated, and signing up converts the same row in place (no data to copy).
 * Guests who never come back are deleted by the daily housekeeping job.
 */
export const GUEST_RETENTION_DAYS = 14;
/** New guest sessions one connection may start per hour (when we can tell connections apart). */
export const GUEST_PER_IP_PER_HOUR = 5;
/** New guest sessions the whole site starts per hour: a ceiling against scripted abuse, far above real traffic. */
export const GUEST_STARTS_PER_HOUR = 300;
/** A guest in a ZIP we have no current ads for makes us scan it. Cap that per guest and per day across the site. */
export const GUEST_NEW_ZIPS_PER_GUEST = 3;
export const GUEST_NEW_ZIP_SCANS_PER_DAY = 25;

const HOUR = 3600000;
const DAY = 24 * HOUR;
const GUEST_EMAIL_DOMAIN = "guest.invalid"; // .invalid never resolves, so nothing is ever sent to it

export const isGuestEmail = (email: string) => email.toLowerCase().endsWith(`@${GUEST_EMAIL_DOMAIN}`);

/** Stable, non-reversible tag for a connection, so rate limits work without storing IP addresses. */
export function ipTag(ip: string | null | undefined): string | null {
  if (!ip || ip === "unknown") return null;
  return createHash("sha256").update(`${env.authSecret}|guest-ip|${ip}`).digest("hex").slice(0, 16);
}

const countEvents = async (name: string, since: number, where?: ReturnType<typeof sql>) => {
  const db = await getDb();
  const [r] = await db.select({ n: count() }).from(schema.events).where(and(eq(schema.events.name, name), gte(schema.events.createdAt, since), ...(where ? [where] : [])));
  return Number(r?.n ?? 0);
};

/** Throws a friendly 429 when guest sessions are being started too fast. */
export async function assertGuestStartAllowed(tag: string | null, now = Date.now()) {
  const sinceHour = now - HOUR;
  if (tag && (await countEvents("guest.started", sinceHour, sql`json_extract(${schema.events.props}, '$.ip') = ${tag}`)) >= GUEST_PER_IP_PER_HOUR)
    throw new UserError(429, "You've started a few trial sessions already. Create a free account to keep going, or try again in an hour.");
  if ((await countEvents("guest.started", sinceHour)) >= GUEST_STARTS_PER_HOUR)
    throw new UserError(429, "We're getting a lot of visitors right now. Create a free account to jump in, or try again in a few minutes.");
}

export async function createGuest(opts: { ip?: string | null; now?: number } = {}): Promise<User> {
  const now = opts.now ?? Date.now();
  const tag = ipTag(opts.ip);
  await assertGuestStartAllowed(tag, now);
  const db = await getDb();
  const userId = newId();
  const householdId = newId();
  await db.transaction(async (tx) => {
    // "!" is not a bcrypt hash, so no password can ever match it.
    await tx.insert(schema.users).values({ id: userId, email: `guest-${userId}@${GUEST_EMAIL_DOMAIN}`, passwordHash: "!", name: "Guest", role: "user", plan: "free", planSource: "none", trialEndsAt: null, isGuest: true, householdId, lastSeenAt: now });
    await tx.insert(schema.households).values({ id: householdId, name: "My household", inviteCode: await uniqueInviteCode(), ownerId: userId });
    await tx.insert(schema.householdMembers).values({ householdId, userId, role: "owner" });
    await tx.insert(schema.profiles).values({ userId, updatedAt: now });
  });
  await track(userId, "guest.started", tag ? { ip: tag } : {});
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  return user;
}

/**
 * Whether a guest may point the app at `zip`. A ZIP we already have current ads for costs nothing. A new one
 * makes us pull every circular for it (about 50 s of work and a share of the Kroger daily quota), so it is
 * limited per guest and per day. Members are never limited here.
 */
export async function guestMayUseZip(userId: string, zip: string, now = Date.now()): Promise<{ ok: true; scan: boolean } | { ok: false; message: string }> {
  if (await zipHasCurrentAds(zip)) return { ok: true, scan: false };
  const mine = await countEvents("guest.zip_scan", 0, sql`${schema.events.userId} = ${userId}`);
  const today = await countEvents("guest.zip_scan", now - DAY);
  if (mine >= GUEST_NEW_ZIPS_PER_GUEST || today >= GUEST_NEW_ZIP_SCANS_PER_DAY)
    return { ok: false, message: "We're scanning a lot of new areas right now. Create a free account and we'll scan yours as soon as you're in." };
  return { ok: true, scan: true };
}

export async function recordGuestZipScan(userId: string, zip: string) {
  await track(userId, "guest.zip_scan", { zip });
}

/** Deletes `userId` only when it is a guest. Used when a guest signs in to, or signs up as, someone else. */
export async function discardGuest(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const db = await getDb();
  const [u] = await db.select({ isGuest: schema.users.isGuest }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!u?.isGuest) return false;
  await deleteAccount(userId);
  return true;
}

/**
 * Deletes guests nobody has touched for GUEST_RETENTION_DAYS, with their household, pantry, plans and lists.
 * Only ever rows flagged as guests; members, price history and ads are not touched.
 */
export async function purgeStaleGuests(now = Date.now(), days = GUEST_RETENTION_DAYS, batch = 200): Promise<number> {
  const db = await getDb();
  const cutoff = now - days * DAY;
  const stale = await db.select({ id: schema.users.id }).from(schema.users)
    .where(and(eq(schema.users.isGuest, true), lt(sql`coalesce(${schema.users.lastSeenAt}, ${schema.users.createdAt})`, cutoff))).limit(batch);
  let purged = 0;
  for (const g of stale) {
    try { await deleteAccount(g.id); purged++; } catch (e) { console.error("[guests] could not purge", g.id, e instanceof Error ? e.message : e); }
  }
  return purged;
}
