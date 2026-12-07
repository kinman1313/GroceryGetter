import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Household, Profile, User } from "@/db/schema";
import { env } from "@/lib/env";
import { readSession } from "./session";

export * from "./session";
export * from "./password";

export class AuthError extends Error {
  constructor(public status: 401 | 402 | 403, message: string) { super(message); }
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

export type Viewer = { user: User; profile: Profile; household: Household; isPro: boolean; isAdmin: boolean };

/** Resolves the signed-in user with fresh DB state (plan, household) or null. */
export async function getViewer(): Promise<Viewer | null> {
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
  const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id)).limit(1);
  let household: Household | undefined;
  if (user.householdId) [household] = await db.select().from(schema.households).where(eq(schema.households.id, user.householdId)).limit(1);
  if (!profile || !household) return null;
  // Expired paid periods fall back to free (webhook lag / sandbox).
  // Sandbox (unpaid) Pro only counts where sandbox billing is allowed, never on the live site.
  const sandboxOk = user.planSource !== "sandbox" || env.billingSandboxAllowed;
  const isPro = sandboxOk && user.plan === "pro" && (user.planCancelAt == null || user.planCancelAt > Date.now()) && (user.planRenewsAt == null || user.planRenewsAt + 3 * 86400000 > Date.now() || user.planSource !== "stripe");
  void db.update(schema.users).set({ lastSeenAt: Date.now() }).where(eq(schema.users.id, user.id)).catch(() => {});
  return { user, profile, household, isPro: isPro || user.role === "admin", isAdmin: user.role === "admin" };
}

export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) throw new AuthError(401, "Sign in required");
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
