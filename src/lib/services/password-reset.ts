import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { sendEmail } from "@/lib/email";
import { passwordResetEmail } from "@/lib/email/templates";
import { UserError } from "./users";

/** A reset link works once and for this long. */
export const RESET_TTL_MS = 60 * 60 * 1000;
/** At most one link a minute and five a day per account, so the form cannot be used to flood someone's inbox. */
export const RESET_MIN_GAP_MS = 60 * 1000;
export const RESET_MAX_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

export const INVALID_LINK = "This reset link is invalid or has expired. Request a new one.";

const normalizeEmail = (e: string) => e.trim().toLowerCase();
export const hashResetToken = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Creates a reset token for a user and returns the raw token (only ever emailed, never stored), or null when this account asked too recently.
 * Older unused links stop working the moment a newer one is issued.
 */
export async function issueResetToken(userId: string, now = Date.now()): Promise<string | null> {
  const db = await getDb();
  const recent = await db.select({ createdAt: schema.passwordResets.createdAt }).from(schema.passwordResets)
    .where(and(eq(schema.passwordResets.userId, userId), gt(schema.passwordResets.createdAt, now - DAY_MS)));
  if (recent.length >= RESET_MAX_PER_DAY) return null;
  if (recent.some((r) => now - r.createdAt < RESET_MIN_GAP_MS)) return null;
  const token = randomBytes(32).toString("base64url");
  await db.update(schema.passwordResets).set({ usedAt: now }).where(and(eq(schema.passwordResets.userId, userId), isNull(schema.passwordResets.usedAt)));
  await db.insert(schema.passwordResets).values({ id: newId(), userId, tokenHash: hashResetToken(token), expiresAt: now + RESET_TTL_MS, createdAt: now });
  return token;
}

/**
 * Starts a reset for whoever owns this email. Callers always show the same answer whether or not the email has an account.
 * Without a Resend key nothing is sent (the link is only printed outside production), never faked as sent.
 */
export async function requestPasswordReset(emailRaw: string): Promise<{ attempted: boolean }> {
  const email = normalizeEmail(emailRaw);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { attempted: false };
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (!user) return { attempted: false };
  const token = await issueResetToken(user.id);
  if (!token) return { attempted: false };
  const link = `${env.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
  try {
    const res = await sendEmail(passwordResetEmail({ to: user.email, name: user.name, link, minutes: RESET_TTL_MS / 60000 }));
    if (!res.sent && process.env.NODE_ENV !== "production") console.info(`[password-reset] email is not configured; reset link for ${user.email}: ${link}`);
  } catch (err) {
    console.error("[password-reset] could not send the reset email:", err instanceof Error ? err.message : err);
  }
  return { attempted: true };
}

/** Sets a new password from an emailed token. The token is spent, and every other open link for the account is cancelled. */
export async function resetPassword(token: string, newPassword: string, now = Date.now()): Promise<void> {
  const problem = passwordProblem(newPassword);
  if (problem) throw new UserError(400, problem);
  if (!token || token.length < 20 || token.length > 200) throw new UserError(400, INVALID_LINK);
  const db = await getDb();
  const [row] = await db.select().from(schema.passwordResets)
    .where(and(eq(schema.passwordResets.tokenHash, hashResetToken(token)), isNull(schema.passwordResets.usedAt), gt(schema.passwordResets.expiresAt, now)))
    .limit(1);
  if (!row) throw new UserError(400, INVALID_LINK);
  const passwordHash = await hashPassword(newPassword);
  await db.transaction(async (tx) => {
    // Spend the token first; if two requests race, only the one that flips usedAt wins.
    const spent = await tx.update(schema.passwordResets).set({ usedAt: now }).where(and(eq(schema.passwordResets.id, row.id), isNull(schema.passwordResets.usedAt))).returning({ id: schema.passwordResets.id });
    if (!spent.length) throw new UserError(400, INVALID_LINK);
    await tx.update(schema.users).set({ passwordHash }).where(eq(schema.users.id, row.userId));
    await tx.update(schema.passwordResets).set({ usedAt: now }).where(and(eq(schema.passwordResets.userId, row.userId), isNull(schema.passwordResets.usedAt), ne(schema.passwordResets.id, row.id)));
  });
}
