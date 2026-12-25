import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { DAY_MS, MAX_REWARDED_REFERRALS, PRO_REFERRAL_DAYS, PRO_REFERRAL_MONTHS } from "@/lib/auth/access";
import { newId, shortCode } from "@/lib/ids";
import { applyStripeReferralCredit, billingMode } from "./billing";
import { track } from "./events";

export type ReferrerInfo = {
  id: string;
  name: string;
  referralCode: string;
};

export type ReferralSummary = {
  code: string;
  count: number;
  maxReferrals: number;
  monthsPerReferral: number;
  daysPerReferral: number;
  totalMonthsEarned: number;
  totalDaysEarned: number;
  recent: {
    id: string;
    referredName: string;
    bonusDays: number;
    rewardMode: "trial_extended" | "stripe_credit" | "plan_extended";
    createdAt: number;
  }[];
};

const normalizeCode = (code: string) => code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function uniqueReferralCode(): Promise<string> {
  const db = await getDb();
  for (let i = 0; i < 10; i++) {
    const code = shortCode(8).toUpperCase();
    const [hit] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.referralCode, code))
      .limit(1);
    if (!hit) return code;
  }
  return shortCode(10).toUpperCase();
}

/** Ensures a real (non-guest) user has a persistent personal referral code. */
export async function ensureReferralCode(userId: string): Promise<string> {
  const db = await getDb();
  const [user] = await db
    .select({ id: schema.users.id, referralCode: schema.users.referralCode, isGuest: schema.users.isGuest })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!user || user.isGuest) return "";
  if (user.referralCode) return user.referralCode;
  const code = await uniqueReferralCode();
  await db.update(schema.users).set({ referralCode: code }).where(eq(schema.users.id, userId));
  return code;
}

/** Looks up a valid, non-guest referrer by referral code. Returns null for blank/invalid codes. */
export async function findReferrerByCode(rawCode?: string | null): Promise<ReferrerInfo | null> {
  if (!rawCode) return null;
  const clean = normalizeCode(rawCode);
  if (clean.length < 4 || clean.length > 16) return null;
  const db = await getDb();
  const [row] = await db
    .select({ id: schema.users.id, name: schema.users.name, referralCode: schema.users.referralCode })
    .from(schema.users)
    .where(and(eq(schema.users.referralCode, clean), eq(schema.users.isGuest, false)))
    .limit(1);
  if (!row?.referralCode) return null;
  return { id: row.id, name: row.name, referralCode: row.referralCode };
}

/** Summary of a user's referral link, earned months, and recent friends who joined. */
export async function referralSummary(userId: string): Promise<ReferralSummary> {
  const code = await ensureReferralCode(userId);
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.referrals)
    .where(eq(schema.referrals.referrerId, userId))
    .orderBy(desc(schema.referrals.createdAt));

  return {
    code,
    count: rows.length,
    maxReferrals: MAX_REWARDED_REFERRALS,
    monthsPerReferral: PRO_REFERRAL_MONTHS,
    daysPerReferral: PRO_REFERRAL_DAYS,
    totalMonthsEarned: rows.length * PRO_REFERRAL_MONTHS,
    totalDaysEarned: rows.reduce((acc, r) => acc + r.bonusDays, 0),
    recent: rows.slice(0, 10).map((r) => ({
      id: r.id,
      referredName: r.referredName,
      bonusDays: r.bonusDays,
      rewardMode: r.rewardMode,
      createdAt: r.createdAt,
    })),
  };
}

/**
 * Credits the referrer with 2 months (60 days) of Pro free when a referred friend creates an account.
 * Guards against self-referral, duplicate rewards, guest referrers, and the per-account cap.
 */
export async function applyReferralReward(
  referrerId: string,
  referredUserId: string,
  referredName: string,
): Promise<{ rewarded: boolean; rewardMode?: "trial_extended" | "stripe_credit" | "plan_extended" }> {
  if (!referrerId || !referredUserId || referrerId === referredUserId) return { rewarded: false };
  const db = await getDb();

  const [referrer] = await db.select().from(schema.users).where(eq(schema.users.id, referrerId)).limit(1);
  if (!referrer || referrer.isGuest) return { rewarded: false };

  const [alreadyReferred] = await db
    .select({ id: schema.referrals.id })
    .from(schema.referrals)
    .where(eq(schema.referrals.referredUserId, referredUserId))
    .limit(1);
  if (alreadyReferred) return { rewarded: false };

  const existing = await db
    .select({ id: schema.referrals.id })
    .from(schema.referrals)
    .where(eq(schema.referrals.referrerId, referrerId));
  if (existing.length >= MAX_REWARDED_REFERRALS) return { rewarded: false };

  const now = Date.now();
  const bonusMs = PRO_REFERRAL_DAYS * DAY_MS;
  let rewardMode: "trial_extended" | "stripe_credit" | "plan_extended" = "trial_extended";

  if (referrer.plan === "pro" && referrer.planSource === "stripe" && referrer.stripeCustomerId && billingMode() === "stripe") {
    try {
      const credited = await applyStripeReferralCredit(referrer.stripeCustomerId, referredName);
      if (credited) rewardMode = "stripe_credit";
    } catch (err) {
      // Never block a friend's signup if Stripe is briefly unreachable; fall back to extending Pro time locally.
      console.error("[referrals] Stripe credit failed, falling back to trial extension:", err instanceof Error ? err.message : err);
    }
  }

  if (rewardMode !== "stripe_credit") {
    const nextTrialEnd = Math.max(now, referrer.trialEndsAt ?? 0) + bonusMs;
    if (referrer.plan === "pro") {
      rewardMode = "plan_extended";
      const nextRenew = referrer.planRenewsAt ? Math.max(now, referrer.planRenewsAt) + bonusMs : null;
      await db
        .update(schema.users)
        .set({
          trialEndsAt: nextTrialEnd,
          trialReminderSentAt: null,
          ...(nextRenew ? { planRenewsAt: nextRenew } : {}),
        })
        .where(eq(schema.users.id, referrer.id));
    } else {
      await db
        .update(schema.users)
        .set({ trialEndsAt: nextTrialEnd, trialReminderSentAt: null })
        .where(eq(schema.users.id, referrer.id));
    }
  }

  await db.insert(schema.referrals).values({
    id: newId(),
    referrerId: referrer.id,
    referredUserId,
    referredName: referredName.slice(0, 60),
    bonusDays: PRO_REFERRAL_DAYS,
    rewardMode,
  });

  await track(referrer.id, "referral.rewarded", {
    referredUserId,
    bonusDays: PRO_REFERRAL_DAYS,
    rewardMode,
  });

  return { rewarded: true, rewardMode };
}