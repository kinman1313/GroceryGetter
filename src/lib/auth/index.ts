import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Household, Profile, User } from "@/db/schema";
import { readSession } from "./session";

export * from "./session";
export * from "./password";

export class AuthError extends Error {
  constructor(public status: 401 | 402 | 403, message: string) { super(message); }
}

export type Viewer = { user: User; profile: Profile; household: Household; isPro: boolean; isAdmin: boolean };

/** Resolves the signed-in user with fresh DB state (plan, household) or null. */
export async function getViewer(): Promise<Viewer | null> {
  const claims = await readSession();
  if (!claims) return null;
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, claims.sub)).limit(1);
  if (!user) return null;
  const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, user.id)).limit(1);
  let household: Household | undefined;
  if (user.householdId) [household] = await db.select().from(schema.households).where(eq(schema.households.id, user.householdId)).limit(1);
  if (!profile || !household) return null;
  // Expired paid periods fall back to free (webhook lag / sandbox).
  const isPro = user.plan === "pro" && (user.planCancelAt == null || user.planCancelAt > Date.now()) && (user.planRenewsAt == null || user.planRenewsAt + 3 * 86400000 > Date.now() || user.planSource !== "stripe");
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
