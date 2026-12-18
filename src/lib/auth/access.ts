import type { User } from "@/db/schema";

/** Every new account gets this many days of Pro free, no card needed. */
export const PRO_TRIAL_DAYS = 28;
export const DAY_MS = 86400000;

export type TrialState = { endsAt: number; daysLeft: number };
export type ProAccess = { isPro: boolean; paid: boolean; trial: TrialState | null; trialEnded: boolean; guest: boolean };

/**
 * Who gets Pro, and why. Paid Pro (Stripe, admin, or sandbox where allowed) wins; otherwise an
 * unexpired free trial counts. Expired paid periods fall back to free (webhook lag / sandbox), and
 * sandbox (unpaid) Pro only counts where sandbox billing is allowed, never on the live site.
 *
 * A guest (someone trying the app before signing up) gets the full Pro experience as a preview, with no trial
 * clock: the 28 days start when they create an account. Nothing they do is tied to an email until then.
 */
export function proAccess(user: Pick<User, "plan" | "planSource" | "planCancelAt" | "planRenewsAt" | "role" | "trialEndsAt"> & { isGuest?: boolean }, now: number, sandboxAllowed: boolean): ProAccess {
  if (user.isGuest) return { isPro: true, paid: false, trial: null, trialEnded: false, guest: true };
  const sandboxOk = user.planSource !== "sandbox" || sandboxAllowed;
  const paid = user.role === "admin" || (sandboxOk && user.plan === "pro" && (user.planCancelAt == null || user.planCancelAt > now) && (user.planRenewsAt == null || user.planRenewsAt + 3 * DAY_MS > now || user.planSource !== "stripe"));
  const onTrial = !paid && user.trialEndsAt != null && user.trialEndsAt > now;
  return {
    isPro: paid || onTrial,
    paid,
    trial: onTrial ? { endsAt: user.trialEndsAt!, daysLeft: Math.max(1, Math.ceil((user.trialEndsAt! - now) / DAY_MS)) } : null,
    trialEnded: !paid && user.trialEndsAt != null && user.trialEndsAt <= now,
    guest: false,
  };
}

