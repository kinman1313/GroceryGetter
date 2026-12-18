import { and, eq, gt, isNull, lte } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { env } from "@/lib/env";
import { proAccess, DAY_MS } from "@/lib/auth/access";
import { sendEmail } from "@/lib/email";
import { trialEndingEmail } from "@/lib/email/templates";
import { track } from "./events";

/** Days before the trial ends that the reminder goes out (the daily job catches anyone inside this window). */
export const TRIAL_REMINDER_DAYS = 3;
const BATCH = 200;

/**
 * Daily: email each user whose free trial ends within TRIAL_REMINDER_DAYS, once. Skips anyone who
 * already pays. A user is marked only after Resend accepted the email, and the idempotency key keeps
 * a retried run from sending a second copy. One failed address doesn't stop the rest.
 */
export async function sendTrialReminders(now = Date.now()): Promise<{ sent: number; skipped: number; failed: number; disabled?: true }> {
  if (!env.email.enabled) return { sent: 0, skipped: 0, failed: 0, disabled: true };
  const db = await getDb();
  const due = await db.select().from(schema.users).where(and(
    eq(schema.users.isGuest, false),
    isNull(schema.users.trialReminderSentAt),
    gt(schema.users.trialEndsAt, now),
    lte(schema.users.trialEndsAt, now + TRIAL_REMINDER_DAYS * DAY_MS),
  )).limit(BATCH);
  let sent = 0, skipped = 0, failed = 0;
  for (const user of due) {
    const access = proAccess(user, now, env.billingSandboxAllowed);
    if (access.paid || !access.trial) {
      // Already paying: nothing to remind about; mark it so we don't look again.
      await db.update(schema.users).set({ trialReminderSentAt: now }).where(eq(schema.users.id, user.id));
      skipped++;
      continue;
    }
    try {
      await sendEmail(trialEndingEmail({ to: user.email, name: user.name, daysLeft: access.trial.daysLeft, endsAt: access.trial.endsAt, appUrl: env.appUrl, yearly: Boolean(env.stripe.yearlyPriceId) }), `trial-ending/${user.id}`);
      await db.update(schema.users).set({ trialReminderSentAt: now }).where(eq(schema.users.id, user.id));
      await track(user.id, "email.trial_ending_sent", { daysLeft: access.trial.daysLeft });
      sent++;
    } catch (err) {
      console.error("[trial-reminders] send failed", user.id, err instanceof Error ? err.message : err);
      failed++;
    }
  }
  return { sent, skipped, failed };
}
