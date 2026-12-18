import { describe, it, expect } from "vitest";
import { proAccess, PRO_TRIAL_DAYS, DAY_MS } from "@/lib/auth/access";
import { checkoutTrialEnd } from "@/lib/services/billing";

const now = Date.UTC(2026, 11, 8, 12);
const free = { plan: "free" as const, planSource: "none" as const, planCancelAt: null, planRenewsAt: null, role: "user" as const, trialEndsAt: null as number | null };

describe("Pro free trial", () => {
  it("lasts four weeks", () => expect(PRO_TRIAL_DAYS).toBe(28));

  it("gives a brand-new account Pro, counting the days left", () => {
    const a = proAccess({ ...free, trialEndsAt: now + PRO_TRIAL_DAYS * DAY_MS }, now, false);
    expect(a).toMatchObject({ isPro: true, paid: false, trialEnded: false });
    expect(a.trial?.daysLeft).toBe(28);
    expect(proAccess({ ...free, trialEndsAt: now + 3 * DAY_MS + 1 }, now, false).trial?.daysLeft).toBe(4);
    // The last hours still count as a day left, never zero.
    expect(proAccess({ ...free, trialEndsAt: now + 3600000 }, now, false).trial?.daysLeft).toBe(1);
  });

  it("falls back to Free when the trial ends, and says so", () => {
    const a = proAccess({ ...free, trialEndsAt: now - 1 }, now, false);
    expect(a).toEqual({ isPro: false, paid: false, trial: null, trialEnded: true, guest: false });
  });

  it("leaves accounts from before trials existed exactly as they were", () => {
    expect(proAccess(free, now, false)).toEqual({ isPro: false, paid: false, trial: null, trialEnded: false, guest: false });
  });

  it("lets a paid plan take over from the trial", () => {
    const paid = proAccess({ ...free, plan: "pro", planSource: "stripe", planRenewsAt: now + 20 * DAY_MS, trialEndsAt: now + 10 * DAY_MS }, now, false);
    expect(paid).toMatchObject({ isPro: true, paid: true, trial: null, trialEnded: false });
    // A cancelled subscription after the trial has run out is plain Free, not "trial ended".
    const lapsed = proAccess({ ...free, plan: "pro", planSource: "stripe", planCancelAt: now - DAY_MS, trialEndsAt: now - 5 * DAY_MS }, now, false);
    expect(lapsed).toMatchObject({ isPro: false, paid: false, trialEnded: true });
  });

  it("keeps the existing paid-plan rules", () => {
    expect(proAccess({ ...free, role: "admin" }, now, false).isPro).toBe(true);
    expect(proAccess({ ...free, plan: "pro", planSource: "sandbox" }, now, false).isPro).toBe(false);
    expect(proAccess({ ...free, plan: "pro", planSource: "sandbox" }, now, true).isPro).toBe(true);
    expect(proAccess({ ...free, plan: "pro", planSource: "stripe", planRenewsAt: now - 4 * DAY_MS }, now, false).isPro).toBe(false);
    expect(proAccess({ ...free, plan: "pro", planSource: "stripe", planRenewsAt: now - 2 * DAY_MS }, now, false).isPro).toBe(true);
  });
});

describe("subscribing during the trial", () => {
  it("bills when the trial ends, so the free days left are kept", () => {
    const ends = now + 20 * DAY_MS;
    expect(checkoutTrialEnd({ trialEndsAt: ends }, now)).toBe(Math.floor(ends / 1000));
  });
  it("bills right away in the trial's last two days, or with no trial", () => {
    expect(checkoutTrialEnd({ trialEndsAt: now + 47 * 3600000 }, now)).toBeUndefined();
    expect(checkoutTrialEnd({ trialEndsAt: now - DAY_MS }, now)).toBeUndefined();
    expect(checkoutTrialEnd({ trialEndsAt: null }, now)).toBeUndefined();
  });
});
