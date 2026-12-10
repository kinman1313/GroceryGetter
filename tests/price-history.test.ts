import { describe, it, expect, beforeAll } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A throwaway database, set before the app modules read it.
const dir = mkdtempSync(path.join(tmpdir(), "gg-prices-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

const { getDb, schema } = await import("@/db");
const { eq } = await import("drizzle-orm");
const { learnRegularPrice, comparableHistory, regularPackageCents, priceRegion } = await import("@/lib/prices/history");
const { applyLearnedRegular, normalizeDeal } = await import("@/lib/normalize");
const { upsertCircular } = await import("@/lib/ingest/pipeline");
const { observationFor, priceHistoryCsv, priceHistoryStats, rejectObservations } = await import("@/lib/prices/store");
const { regularUnitPrice } = await import("@/lib/planner/pricing");
const { receiptLines, savingsEstimated } = await import("@/lib/receipt");
const catalog = (await import("./helpers")).staticCatalog();

type Obs = Parameters<typeof learnRegularPrice>[1][number];
const obs = (weekKey: string, dollarsPerUnit: number, extra: Partial<Obs> = {}): Obs => ({ weekKey, pricePerUnitMicros: Math.round(dollarsPerUnit * 1e6), regularPerUnitMicros: null, packageQty: 18, packageUnit: "ct", ...extra });
const now = (dollarsPerUnit: number) => ({ weekKey: "2026-12-02", pricePerUnitMicros: Math.round(dollarsPerUnit * 1e6), packageQty: 18, packageUnit: "ct" });

describe("learnRegularPrice", () => {
  it("needs three earlier weeks before trusting the highest price seen", () => {
    expect(learnRegularPrice(now(0.15), [obs("2026-11-18", 0.2), obs("2026-11-25", 0.22)])).toBeNull();
    const r = learnRegularPrice(now(0.15), [obs("2026-11-11", 0.19), obs("2026-11-18", 0.2), obs("2026-11-25", 0.22)]);
    expect(r).toMatchObject({ method: "highest_seen", weeks: 3, micros: 220000, lowestMicros: 190000 });
  });

  it("counts each week once, at its best price, even when several ads carried the item", () => {
    const r = learnRegularPrice(now(0.15), [obs("2026-11-11", 0.25), obs("2026-11-11", 0.19), obs("2026-11-18", 0.2), obs("2026-11-25", 0.21)]);
    expect(r?.micros).toBe(210000); // 0.25 was beaten by 0.19 the same week
  });

  it("drops an outlier (a mismatched product) before taking the highest price", () => {
    const r = learnRegularPrice(now(0.15), [obs("2026-11-04", 0.2), obs("2026-11-11", 0.21), obs("2026-11-18", 0.22), obs("2026-11-25", 0.9)]);
    expect(r?.micros).toBe(220000);
  });

  it("prefers regular prices the store printed in earlier ads (median of the latest)", () => {
    const r = learnRegularPrice(now(0.15), [obs("2026-11-18", 0.2, { regularPerUnitMicros: 270000 }), obs("2026-11-25", 0.19, { regularPerUnitMicros: 280000 }), obs("2026-11-11", 0.18, { regularPerUnitMicros: 300000 })]);
    expect(r).toMatchObject({ method: "printed", micros: 280000 });
  });

  it("never lets this week's (or a later week's) price vouch for itself, and forgets prices older than 26 weeks", () => {
    const h = [obs("2026-12-02", 0.4), obs("2026-12-09", 0.4), obs("2026-05-06", 0.4), obs("2026-11-11", 0.2)];
    expect(comparableHistory(now(0.15), h).map((o) => o.weekKey)).toEqual(["2026-11-11"]);
  });

  it("only compares the same unit and a similar package size", () => {
    const h = [obs("2026-11-11", 0.3, { packageQty: 60 }), obs("2026-11-18", 0.3, { packageUnit: "oz" }), obs("2026-11-25", 0.3, { packageQty: 24 })];
    expect(comparableHistory(now(0.15), h).map((o) => o.weekKey)).toEqual(["2026-11-25"]);
  });

  it("returns nothing when history says this week's price is not below it", () => {
    expect(learnRegularPrice(now(0.25), [obs("2026-11-11", 0.19), obs("2026-11-18", 0.2), obs("2026-11-25", 0.22)])).toBeNull();
  });

  it("converts a unit price back to a package price", () => {
    expect(regularPackageCents(220000, 18)).toBe(396);
    expect(priceRegion("75013")).toBe("750");
  });
});

describe("applyLearnedRegular", () => {
  const eggs = () => normalizeDeal({ name: "Large Grade A Eggs 18 ct", currentPrice: 2.49 });
  it("measures the discount against the learned regular price", () => {
    const n = eggs();
    const learned = applyLearnedRegular(n, Math.round((3.99 / 18) * 1e6));
    expect(learned.historyRegularCents).toBe(399);
    expect(learned.discountPct).toBeCloseTo(1 - 249 / 399, 3);
    expect(learned.dealScore).toBeCloseTo(learned.discountPct! * learned.matchConfidence, 3);
  });
  it("leaves a deal alone when the ad printed its own regular price, or history is not above today's price", () => {
    const printed = normalizeDeal({ name: "Large Grade A Eggs 18 ct", currentPrice: 2.49, originalPrice: 3.49 });
    expect(applyLearnedRegular(printed, 300000)).toBe(printed);
    expect(applyLearnedRegular(eggs(), 100000)).toEqual(eggs());
    expect(applyLearnedRegular(eggs(), null)).toEqual(eggs());
  });
});

describe("savings basis 'history'", () => {
  it("regularUnitPrice uses a learned price after a printed one, and never for sample ads", () => {
    const deal = { id: "d", source: "flipp", chainSlug: "fiesta", chainName: "Fiesta Mart", canonicalId: "eggs", rawName: "Eggs 18 ct", dealType: "regular" as const, priceCents: 249, packageQty: 18, packageUnit: "ct", pricePerUnitMicros: Math.round((2.49 / 18) * 1e6), discountPct: 0.37, qtyRequired: 1, conditions: { loyaltyRequired: false, digitalCouponRequired: false, limit: null, minQty: null, memberOnly: false, notes: [] }, matchConfidence: 0.9, imageUrl: null, status: "active" as const, originalPriceCents: null, historyRegularCents: 399 };
    const r = regularUnitPrice(catalog.eggs, deal);
    expect(r.basis).toBe("history");
    expect(Math.abs(r.micros - (3.99 / 18) * 1e6)).toBeLessThanOrEqual(2);
    expect(regularUnitPrice(catalog.eggs, { ...deal, originalPriceCents: 349 }).basis).toBe("store");
    expect(regularUnitPrice(catalog.eggs, { ...deal, source: "demo" }).basis).toBe("typical");
  });
  it("a saving against the store's own history is not marked as an estimate", () => {
    const item = (retailBasis: "store" | "history" | "typical") => ({ label: "Eggs", qty: 1, unitLabel: null, storeName: "Fiesta Mart", estPriceCents: 249, retailPriceCents: 399, checked: true, retailBasis });
    expect(savingsEstimated(receiptLines([item("history"), item("store")]))).toBe(false);
    expect(savingsEstimated(receiptLines([item("history"), item("typical")]))).toBe(true);
    expect(receiptLines([item("history")])[0].retailBasis).toBe("history");
  });
});

describe("recording prices through ingestion", () => {
  const center = { zip: "75013", lat: 33.11, lng: -96.68, city: "Allen", state: "TX", approximate: false };
  const week = (weekKey: string, price: number, source: "flipp" | "demo" = "flipp") => {
    const from = Date.parse(`${weekKey}T05:00:00Z`);
    return {
      source, externalId: `fiesta-${source}-${weekKey}`, chainLabel: "Fiesta Mart", title: "Weekly ad", validFrom: from, validTo: from + 7 * 86400000 - 1,
      items: [
        { externalId: "eggs-18", name: "Large Grade A Eggs 18 ct", currentPrice: price },
        { externalId: "soap", name: "Dawn Dish Soap 19.4 oz", currentPrice: 2.99 }, // non-food: never recorded
      ],
    };
  };
  const eggsDeal = async (source = "flipp") => {
    const db = await getDb();
    const rows = await db.select().from(schema.deals).where(eq(schema.deals.externalId, "eggs-18"));
    return rows.find((r) => r.source === source)!;
  };

  beforeAll(async () => {
    for (const [wk, p] of [["2026-11-11", 3.49], ["2026-11-18", 2.99], ["2026-11-25", 3.99]] as const) await upsertCircular(week(wk, p), center);
  }, 60000);

  it("keeps one food price per item per week, and none from sample ads", async () => {
    await upsertCircular(week("2026-11-25", 9.99, "demo"), center);
    const db = await getDb();
    const rows = await db.select().from(schema.priceObservations);
    expect(rows.map((r) => [r.weekKey, r.priceCents, r.region, r.chainSlug]).sort()).toEqual([
      ["2026-11-11", 349, "750", "fiesta_mart"], ["2026-11-18", 299, "750", "fiesta_mart"], ["2026-11-25", 399, "750", "fiesta_mart"],
    ]);
    expect(rows.every((r) => r.canonicalId === "eggs" && r.source === "flipp")).toBe(true);
  });

  it("re-reading the same ad updates that week's price instead of adding a row", async () => {
    await upsertCircular(week("2026-11-25", 3.99), center);
    const db = await getDb();
    expect((await db.select().from(schema.priceObservations)).length).toBe(3);
  });

  it("prices a new week's deal against the store's own highest earlier price", async () => {
    await upsertCircular(week("2026-12-02", 2.49), center);
    const d = await eggsDeal();
    expect(d.historyRegularCents).toBe(399);
    expect(d.discountPct).toBeCloseTo(1 - 249 / 399, 3);
  });

  it("sample ads never use history", async () => {
    await upsertCircular(week("2026-12-02", 2.49, "demo"), center);
    expect((await eggsDeal("demo")).historyRegularCents).toBeNull();
  });

  it("prices shoppers reported wrong stop counting", async () => {
    await rejectObservations([{ source: "flipp", externalId: "eggs-18", zip: "75013", validFrom: Date.parse("2026-11-25T05:00:00Z") }]);
    await upsertCircular(week("2026-12-02", 2.49), center); // only two good weeks left: too thin to learn from
    expect((await eggsDeal()).historyRegularCents).toBeNull();
  });

  it("reports stats and exports CSV", async () => {
    const s = await priceHistoryStats();
    expect(s).toMatchObject({ observations: 4, matched: 4, chains: 1, weeks: 4, firstWeek: "2026-11-11", lastWeek: "2026-12-02" });
    const text = await new Response(priceHistoryCsv(2)).text();
    const lines = text.trim().split("\n");
    expect(lines[0].startsWith("week_key,chain_name")).toBe(true);
    expect(lines.length).toBe(5); // header + 4 rows, paged 2 at a time
    expect(lines[1]).toContain("Large Grade A Eggs 18 ct");
  });

  it("records the printed regular price per unit when the ad gives one", () => {
    const o = observationFor({ source: "flipp", externalId: "x", zip: "75013", chainSlug: "c", chainName: "C", rawName: "Eggs 18 ct", rawPriceText: null, canonicalId: "eggs", matchConfidence: 0.9, dealType: "regular", priceCents: 250, originalPriceCents: 500, qtyRequired: 1, packageQty: 18, packageUnit: "ct", pricePerUnitMicros: 138889, conditions: null, validFrom: Date.parse("2026-12-03T05:00:00Z"), validTo: 0, isFood: true });
    expect(o.weekKey).toBe("2026-12-02");
    expect(o.regularPerUnitMicros).toBe(277778);
    expect(observationFor({ ...o, rawPriceText: null, conditions: null, isFood: true, originalPriceCents: 9000, validFrom: o.validFrom } as never).originalPriceCents).toBeNull(); // 36× the sale price: not believable
  });
});
