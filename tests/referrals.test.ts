import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";

const dir = mkdtempSync(join(tmpdir(), "gg-referrals-"));
process.env.DATABASE_URL = `file:${join(dir, "t.db")}`;

afterAll(() => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows SQLite file-handle release can lag slightly after test completion.
  }
});

import { getDb, schema } from "@/db";
import { DAY_MS, PRO_REFERRAL_DAYS, PRO_TRIAL_DAYS, proAccess } from "@/lib/auth/access";
import { deleteAccount, signup } from "@/lib/services/users";
import { ensureReferralCode, findReferrerByCode, referralSummary } from "@/lib/services/referrals";
import { createGuest } from "@/lib/services/guests";

describe("Pro friend referrals (Give 2 months, get 2 months free)", () => {
  it("gives both referrer and new friend 60 days (2 months) of Pro free", async () => {
    const alice = await signup({ email: "alice-ref@example.com", password: "Password1!", name: "Alice" });
    const code = await ensureReferralCode(alice.id);
    expect(code.length).toBeGreaterThanOrEqual(8);

    const beforeEnd = alice.trialEndsAt!;
    const bob = await signup({
      email: "bob-ref@example.com",
      password: "Password1!",
      name: "Bob",
      referralCode: code,
    });

    // Bob starts with 60 days instead of 28
    const bobDays = Math.round((bob.trialEndsAt! - Date.now()) / DAY_MS);
    expect(bobDays).toBeGreaterThanOrEqual(PRO_REFERRAL_DAYS - 1);
    expect(bobDays).toBeLessThanOrEqual(PRO_REFERRAL_DAYS + 1);

    // Alice gets +60 days stacked on top of her existing trial
    const db = await getDb();
    const [aliceAfter] = await db.select().from(schema.users).where(eq(schema.users.id, alice.id));
    expect(aliceAfter.trialEndsAt!).toBeGreaterThanOrEqual(beforeEnd + PRO_REFERRAL_DAYS * DAY_MS - 5000);

    const summary = await referralSummary(alice.id);
    expect(summary.count).toBe(1);
    expect(summary.totalMonthsEarned).toBe(2);
    expect(summary.recent[0].referredName).toBe("Bob");
  });

  it("revives Pro access for a referrer whose initial trial already expired", async () => {
    const carol = await signup({ email: "carol-ref@example.com", password: "Password1!", name: "Carol" });
    const db = await getDb();
    await db
      .update(schema.users)
      .set({ trialEndsAt: Date.now() - 10 * DAY_MS })
      .where(eq(schema.users.id, carol.id));

    const [expired] = await db.select().from(schema.users).where(eq(schema.users.id, carol.id));
    expect(proAccess(expired, Date.now(), false).isPro).toBe(false);

    const code = await ensureReferralCode(carol.id);
    await signup({ email: "dave-ref@example.com", password: "Password1!", name: "Dave", referralCode: code });

    const [revived] = await db.select().from(schema.users).where(eq(schema.users.id, carol.id));
    const access = proAccess(revived, Date.now(), false);
    expect(access.isPro).toBe(true);
    expect(access.trial?.daysLeft).toBeGreaterThanOrEqual(PRO_REFERRAL_DAYS - 1);
  });

  it("works when a guest converts their session via a referral link", async () => {
    const referrer = await signup({ email: "erin-ref@example.com", password: "Password1!", name: "Erin" });
    const code = await ensureReferralCode(referrer.id);
    const guest = await createGuest();

    const converted = await signup(
      { email: "frank-ref@example.com", password: "Password1!", name: "Frank", referralCode: code },
      { guestId: guest.id },
    );

    expect(converted.id).toBe(guest.id);
    const days = Math.round((converted.trialEndsAt! - Date.now()) / DAY_MS);
    expect(days).toBeGreaterThanOrEqual(PRO_REFERRAL_DAYS - 1);

    const summary = await referralSummary(referrer.id);
    expect(summary.count).toBe(1);
    expect(summary.recent[0].referredName).toBe("Frank");
  });

  it("ignores invalid referral codes gracefully without blocking signup and preserves rewards if friend deletes account", async () => {
    const solo = await signup({
      email: "grace-ref@example.com",
      password: "Password1!",
      name: "Grace",
      referralCode: "NOTAREALCODE",
    });
    const days = Math.round((solo.trialEndsAt! - Date.now()) / DAY_MS);
    expect(days).toBeGreaterThanOrEqual(PRO_TRIAL_DAYS - 1);
    expect(days).toBeLessThanOrEqual(PRO_TRIAL_DAYS + 1);
    expect(await findReferrerByCode("NOTAREALCODE")).toBeNull();

    const code = await ensureReferralCode(solo.id);
    const tempFriend = await signup({
      email: "temp-friend@example.com",
      password: "Password1!",
      name: "Temp",
      referralCode: code,
    });
    await deleteAccount(tempFriend.id);

    const summary = await referralSummary(solo.id);
    expect(summary.count).toBe(1);
    expect(summary.totalMonthsEarned).toBe(2);
  });
});