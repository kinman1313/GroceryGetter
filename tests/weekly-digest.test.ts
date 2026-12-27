import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "gg-weekly-digest-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
process.env.RESEND_API_KEY = "re_test_digest";
process.env.NEXT_PUBLIC_APP_URL = "https://yourgrocerygetter.com";

const { eq } = await import("drizzle-orm");
const { getDb, schema } = await import("@/db");
const {
  digestUnsubscribeToken,
  digestWeekKey,
  sendWeeklyDigests,
  setWeeklyDigestOptIn,
  verifyDigestUnsubscribeToken,
} = await import("@/lib/services/weekly-digest");
const { weeklyDealsDigestEmail } = await import("@/lib/email/templates");

afterAll(() => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows SQLite file-handle release can lag slightly.
  }
});

// Wednesday, Jan 6, 2027 13:00 UTC (7:00 AM CST)
const WED_1 = Date.UTC(2027, 0, 6, 13, 0);
const DAY = 86400000;

type ResendCall = {
  headers: Record<string, string>;
  body: { to: string[]; subject: string; text: string; html: string; headers?: Record<string, string> };
};
let calls: ResendCall[] = [];
const mockResend = (fail: Set<string> = new Set()) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      calls.push({ headers: init.headers as Record<string, string>, body });
      if (fail.has(body.to[0])) return new Response(JSON.stringify({ message: "boom" }), { status: 500 });
      return new Response(JSON.stringify({ id: `email_${calls.length}` }), { status: 200 });
    }),
  );

async function seedUser(opts: {
  id: string;
  zip: string | null;
  city?: string | null;
  state?: string | null;
  optIn?: boolean;
  onboarded?: boolean;
  isGuest?: boolean;
  allergens?: string[];
  lastDigestWeek?: string | null;
}) {
  const db = await getDb();
  await db.insert(schema.households).values({
    id: `h_${opts.id}`,
    name: "Test",
    inviteCode: opts.id.toUpperCase().slice(-8).padStart(8, "W"),
    ownerId: opts.id,
  });
  await db.insert(schema.users).values({
    id: opts.id,
    email: `${opts.id}@example.com`,
    passwordHash: "x",
    name: `Alex ${opts.id}`,
    householdId: `h_${opts.id}`,
    isGuest: opts.isGuest ?? false,
    lastDigestWeek: opts.lastDigestWeek ?? null,
  });
  await db.insert(schema.profiles).values({
    userId: opts.id,
    zip: opts.zip,
    city: opts.city ?? "Allen",
    state: opts.state ?? "TX",
    weeklyDigestOptIn: opts.optIn ?? true,
    onboarded: opts.onboarded ?? true,
    allergens: opts.allergens ?? [],
  });
}

async function seedDeal(opts: {
  id: string;
  zip: string;
  chainSlug: string;
  chainName: string;
  canonicalId: string;
  rawName: string;
  priceCents: number;
  discountPct: number;
}) {
  const db = await getDb();
  const circId = `circ_${opts.zip}_${opts.chainSlug}`;
  await db
    .insert(schema.circulars)
    .values({
      id: circId,
      source: "flipp",
      externalId: circId,
      chainSlug: opts.chainSlug,
      chainName: opts.chainName,
      zip: opts.zip,
      validFrom: WED_1 - DAY,
      validTo: WED_1 + 14 * DAY,
      fetchedAt: WED_1,
    })
    .onConflictDoNothing();
  await db.insert(schema.deals).values({
    id: opts.id,
    circularId: circId,
    source: "flipp",
    externalId: opts.id,
    chainSlug: opts.chainSlug,
    chainName: opts.chainName,
    zip: opts.zip,
    rawName: opts.rawName,
    canonicalId: opts.canonicalId,
    matchConfidence: 0.95,
    category: "Meat & Seafood",
    dealType: "regular",
    priceCents: opts.priceCents,
    packageQty: 16,
    packageUnit: "oz",
    pricePerUnitMicros: Math.round((opts.priceCents / 100 / 16) * 1e6),
    discountPct: opts.discountPct,
    dealScore: opts.discountPct * 100,
    conditions: { loyaltyRequired: false, digitalCouponRequired: false, limit: null, minQty: null, memberOnly: false, notes: [] },
    validFrom: WED_1 - DAY,
    validTo: WED_1 + 14 * DAY,
    isFood: true,
    status: "active",
  });
}

beforeAll(async () => {
  await getDb();
  await seedDeal({ id: "d1", zip: "75013", chainSlug: "kroger", chainName: "Kroger", canonicalId: "chicken_thighs", rawName: "Chicken Thighs Family Pack", priceCents: 399, discountPct: 0.48 });
  await seedDeal({ id: "d2", zip: "75013", chainSlug: "aldi", chainName: "ALDI", canonicalId: "eggs", rawName: "Large Eggs 12 ct", priceCents: 219, discountPct: 0.39 });
  await seedDeal({ id: "d3", zip: "75013", chainSlug: "kroger", chainName: "Kroger", canonicalId: "broccoli", rawName: "Fresh Broccoli Crowns", priceCents: 149, discountPct: 0.35 });
  await seedDeal({ id: "d4", zip: "75013", chainSlug: "aldi", chainName: "ALDI", canonicalId: "greek_yogurt", rawName: "Greek Yogurt 32 oz", priceCents: 349, discountPct: 0.31 });
  await seedDeal({ id: "d5", zip: "75013", chainSlug: "kroger", chainName: "Kroger", canonicalId: "rice", rawName: "Long Grain Rice 2 lb", priceCents: 199, discountPct: 0.25 });

  await seedUser({ id: "u_ok", zip: "75013", city: "Allen", state: "TX" });
  await seedUser({ id: "u_dairy_free", zip: "75013", allergens: ["dairy"] });
  await seedUser({ id: "u_optout", zip: "75013", optIn: false });
  await seedUser({ id: "u_guest", zip: "75013", isGuest: true });
  await seedUser({ id: "u_not_onboarded", zip: "75013", onboarded: false });
  await seedUser({ id: "u_empty_zip", zip: "99999" });
}, 60000);

afterEach(() => {
  vi.unstubAllGlobals();
  calls = [];
});

describe("Wednesday weekly deals digest", () => {
  it("computes the same circular week key from Wednesday through Tuesday and rolls over next Wednesday", () => {
    expect(digestWeekKey(WED_1)).toBe("2027-01-06");
    expect(digestWeekKey(WED_1 + 6 * DAY)).toBe("2027-01-06");
    expect(digestWeekKey(WED_1 + 7 * DAY)).toBe("2027-01-13");
  });

  it("sends top 4 local deals with List-Unsubscribe headers, respects allergens, and is idempotent within the week", async () => {
    mockResend();
    const r = await sendWeeklyDigests(WED_1);
    expect(r).toEqual({ weekKey: "2027-01-06", sent: 2, skipped: 1, failed: 0 });
    expect(calls.map((c) => c.body.to[0]).sort()).toEqual(["u_dairy_free@example.com", "u_ok@example.com"]);

    const okCall = calls.find((c) => c.body.to[0] === "u_ok@example.com")!;
    expect(okCall.headers["Idempotency-Key"]).toBe("weekly-digest/u_ok/2027-01-06");
    expect(okCall.body.subject).toContain("Allen, TX");
    expect(okCall.body.subject).toContain("48% off");
    expect(okCall.body.text).toContain("Chicken Thighs Family Pack");
    expect(okCall.body.text).toContain("https://yourgrocerygetter.com/app/plan");
    expect(okCall.body.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(okCall.body.headers?.["List-Unsubscribe"]).toContain("/api/email/unsubscribe?token=");

    // Dairy-allergic user does not get Greek Yogurt in their top 4; gets Rice instead.
    const dfCall = calls.find((c) => c.body.to[0] === "u_dairy_free@example.com")!;
    expect(dfCall.body.text).not.toContain("Greek Yogurt");
    expect(dfCall.body.text).toContain("Long Grain Rice");

    // Re-running the same week sends nothing.
    calls = [];
    expect(await sendWeeklyDigests(WED_1 + DAY)).toEqual({ weekKey: "2027-01-06", sent: 0, skipped: 1, failed: 0 });
    expect(calls).toHaveLength(0);
  });

  it("verifies signed unsubscribe tokens and opts users out cleanly", async () => {
    const token = digestUnsubscribeToken("u_ok");
    expect(verifyDigestUnsubscribeToken(token)).toBe("u_ok");
    expect(verifyDigestUnsubscribeToken(`${token}tampered`)).toBeNull();
    expect(verifyDigestUnsubscribeToken("badtoken")).toBeNull();

    await setWeeklyDigestOptIn("u_ok", false);
    const db = await getDb();
    const [p] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, "u_ok"));
    expect(p.weeklyDigestOptIn).toBe(false);

    // Next week: u_ok is skipped; u_dairy_free still gets the digest.
    mockResend();
    const nextWeek = await sendWeeklyDigests(WED_1 + 7 * DAY);
    expect(nextWeek.sent).toBe(1);
    expect(calls.map((c) => c.body.to[0])).toEqual(["u_dairy_free@example.com"]);
  });

  it("leaves a failed send unmarked so a retry delivers it, and escapes HTML cleanly", async () => {
    await seedUser({ id: "u_retry", zip: "75013" });
    mockResend(new Set(["u_retry@example.com"]));
    const first = await sendWeeklyDigests(WED_1);
    expect(first.failed).toBe(1);

    calls = [];
    mockResend();
    const second = await sendWeeklyDigests(WED_1);
    expect(second.sent).toBe(1);
    expect(calls[0].body.to[0]).toBe("u_retry@example.com");

    const rendered = weeklyDealsDigestEmail({
      to: "a@b.c",
      name: "<Sam>",
      locationLabel: "Allen, TX",
      chainsCount: 2,
      heavyDealsCount: 12,
      deals: [{ name: "Chicken & <Herbs>", chainName: "Kroger", priceText: "$3.99", discountPct: 0.45, unitPriceText: "$1.99/lb" }],
      appUrl: "https://yourgrocerygetter.com",
      unsubscribeUrl: "https://yourgrocerygetter.com/api/email/unsubscribe?token=abc",
      oneClickUnsubscribeUrl: "https://yourgrocerygetter.com/api/email/unsubscribe?token=abc",
    });
    expect(rendered.html).toContain("&lt;Sam&gt;");
    expect(rendered.html).toContain("&lt;Herbs&gt;");
    expect(rendered.html).not.toContain("<Sam>");
  });
});