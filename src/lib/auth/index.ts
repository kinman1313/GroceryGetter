import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Household, Profile, User } from "@/db/schema";
import { env } from "@/lib/env";
import { readSession } from "./session";

export * from "./session";
export * from "./password";
export * from "./access";
import { proAccess, type TrialState } from "./access";

export class AuthError extends Error {
  constructor(public status: 401 | 402 | 403, message: string, public code?: "guest") { super(message); }
}

/**
 * ADMIN_EMAILS is authoritative on every request, not just at signup: an account whose email is
 * listed gets the admin role and a lifetime Pro plan even if it signed up before being listed.
 * Returns the fields to change, or null when the account already matches.
 */
export function adminUpgradePatch(user: Pick<User, "email" | "role" | "plan" | "planSource" | "planCancelAt">, adminEmails: string[]) {
  if (!adminEmails.includes(user.email.trim().toLowerCase())) return null;
  if (user.role === "admin" && user.plan === "pro" && user.planSource === "admin" && user.planCancelAt == null) return null;
  return { role: "admin" as const, plan: "pro" as const, planSource: "admin" as const, planCancelAt: null, planRenewsAt: null };
}

export type Viewer = { user: User; profile: Profile; household: Household; isPro: boolean; isAdmin: boolean; isGuest: boolean; trial: TrialState | null; trialEnded: boolean };

/**
 * Resolves the signed-in user with fresh DB state (plan, household) or null. Memoized per server
 * render, so a layout and its page share one lookup instead of each doing four database round trips.
 */
export const getViewer = cache(loadViewer);

async function loadViewer(): Promise<Viewer | null> {
  const claims = await readSession();
  if (!claims) return null;
  const db = await getDb();
  let [user] = await db.select().from(schema.users).where(eq(schema.users.id, claims.sub)).limit(1);
  if (!user) return null;
  const upgrade = adminUpgradePatch(user, env.adminEmails);
  if (upgrade) {
    await db.update(schema.users).set(upgrade).where(eq(schema.users.id, user.id));
    user = { ...user, ...upgrade };
  }
  const householdId = user.householdId;
  const [[profile], [household]] = await Promise.all([
    db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id)).limit(1),
    householdId ? db.select().from(schema.households).where(eq(schema.households.id, householdId)).limit(1) : Promise.resolve([] as Household[]),
  ]);
  if (!profile || !household) return null;
  const access = proAccess(user, Date.now(), env.billingSandboxAllowed);
  void db.update(schema.users).set({ lastSeenAt: Date.now() }).where(eq(schema.users.id, user.id)).catch(() => {});
  return { user, profile, household, isPro: access.isPro, isAdmin: user.role === "admin", isGuest: user.isGuest, trial: access.trial, trialEnded: access.trialEnded };
}

export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) throw new AuthError(401, "Sign in required");
  return v;
}

/**
 * For everything that makes something permanent or reaches outside the app: saving, sharing, inviting, receipts,
 * billing, voting. A guest is told to create an account (the client turns `code: "guest"` into a sign-up prompt).
 * `what` finishes the sentence "Create a free account to ...".
 */
export async function requireMember(what = "do that"): Promise<Viewer> {
  const v = await requireViewer();
  if (v.isGuest) throw new AuthError(403, `Create a free account to ${what}.`, "guest");
  return v;
}

export async function requirePro(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.isPro) throw new AuthError(402, "GroceryGetter Pro required");
  return v;
}

export async function requireAdmin(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.isAdmin) throw new AuthError(403, "Admin only");
  return v;
}
