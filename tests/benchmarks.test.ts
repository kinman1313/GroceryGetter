import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A throwaway database, set before the app modules read it.
const dir = mkdtempSync(path.join(tmpdir(), "gg-bench-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
for (const k of ["BENCHMARKS_BLS", "BLS_API_KEY", "BENCHMARKS_USDA", "USDA_MARS_API_KEY", "BENCHMARK_TYPICAL_PRICES", "BENCHMARK_SALE_PRICES", "USDA_RETAIL_REPORTS"]) delete process.env[k];

const { getDb, schema } = await import("@/db");
const { eq } = await import("drizzle-orm");
const { CATALOG_BY_ID } = await import("@/data/catalog");
const { normalizeDeal } = await import("@/lib/normalize");
const { upsertCircular } = await import("@/lib/ingest/pipeline");
const { blsAreaForState, blsAreasFor } = await import("@/lib/benchmarks/regions");
const { BLS_ITEMS, blsSeriesIds, parseBlsResponse, parseSeriesId } = await import("@/lib/benchmarks/bls");
const { parseUsdaReport, baseUnitsFor, collectRows, isoDate } = await import("@/lib/benchmarks/usda");
const { applyBenchmarkTypical, catalogWithBenchmarks, benchmarkPlausible } = await import("@/lib/benchmarks/apply");
const { upsertBenchmarks, typicalBenchmarks, saleBenchmarks, refreshBenchmarks, refreshBenchmarksIfDue, benchmarkStats } = await import("@/lib/benchmarks/store");
const { typicalIfEnabled, catalogForZip, dealBenchmarks } = await import("@/lib/benchmarks");
const catalog = (await import("./helpers")).staticCatalog();
type Row = Parameters<typeof upsertBenchmarks>[0][number];

const DAY = 86400000;
const monthOf = (t: number) => new Date(t).toISOString().slice(0, 7);
const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const RECENT_MONTH = monthOf(Date.now() - 40 * DAY);
const OLD_MONTH = monthOf(Date.now() - 400 * DAY);
const blsRow = (canonicalId: string, region: string, period: string, dollarsPerUnit: number): Row => ({ source: "bls", kind: "average", seriesId: `APU${region}TEST-${canonicalId}`, canonicalId, region, period, pricePerUnitMicros: Math.round(dollarsPerUnit * 1e6), rawPrice: dollarsPerUnit, rawUnit: "test", rawItem: canonicalId, sampleSize: null, fetchedAt: Date.now() });

afterEach(() => {
  delete process.env.BENCHMARK_TYPICAL_PRICES;
  delete process.env.BENCHMARK_SALE_PRICES;
});

describe("regions", () => {
  it("maps states to BLS census regions, with the U.S. average as the fallback", () => {
    expect(blsAreaForState("TX")).toBe("0300");
    expect(blsAreaForState("ny")).toBe("0100");
    expect(blsAreaForState("CA")).toBe("0400");
    expect(blsAreaForState("IL")).toBe("0200");
    expect(blsAreasFor("TX")).toEqual(["0300", "0000"]);
    expect(blsAreasFor(null)).toEqual(["0000"]);
    expect(blsAreasFor("ZZ")).toEqual(["0000"]);
  });
});

describe("BLS mapping", () => {
  it("maps only catalog products, each in a unit that converts exactly to the product's base unit", () => {
    const expected: Record<string, number[]> = { oz: [16, 12], floz: [128, 64], ct: [12] };
    for (const item of BLS_ITEMS) {
      const c = CATALOG_BY_ID[item.canonicalId];
      expect(c, item.canonicalId).toBeTruthy();
      expect(expected[c.baseUnit], `${item.canonicalId} ${c.baseUnit}`).toContain(item.perBaseUnits);
    }
    expect(new Set(BLS_ITEMS.map((i) => i.canonicalId)).size).toBe(BLS_ITEMS.length);
  });

  it("builds valid series IDs and reads them back", () => {
    const ids = blsSeriesIds();
    expect(ids).toHaveLength(BLS_ITEMS.length * 5);
    expect(ids).toContain("APU0000708111");
    expect(ids).toContain("APU0300FF1101");
    expect(ids.every((id) => /^APU[0-9A-Z]{10}$/.test(id))).toBe(true);
    expect(parseSeriesId("APU0300FF1101")).toMatchObject({ area: "0300", item: { canonicalId: "chicken_breast" } });
    expect(parseSeriesId("APU0000999999")).toBeNull();
  });

  it("keeps each series' latest month, per base unit, and skips annual averages, gaps and unknown series", () => {
    const rows = parseBlsResponse({
      status: "REQUEST_SUCCEEDED",
      Results: {
        series: [
          { seriesID: "APU0000708111", data: [{ year: "2026", period: "M13", value: "9.99" }, { year: "2026", period: "M10", value: "3.60" }, { year: "2026", period: "M09", value: "3.90" }] },
          { seriesID: "APU0300709112", data: [{ year: "2026", period: "M11", value: "-" }, { year: "2026", period: "M10", value: "4.16" }] },
          { seriesID: "APU0400704111", data: [] },
          { seriesID: "CUUR0000SA0", data: [{ year: "2026", period: "M10", value: "320.1" }] },
        ],
      },
    }, 1);
    expect(rows).toEqual([
      expect.objectContaining({ seriesId: "APU0000708111", canonicalId: "eggs", region: "0000", period: "2026-10", pricePerUnitMicros: 300000, rawPrice: 3.6 }),
      expect.objectContaining({ seriesId: "APU0300709112", canonicalId: "milk", region: "0300", period: "2026-10", pricePerUnitMicros: 32500 }),
    ]);
  });
});

describe("USDA report parsing", () => {
  it("converts published units to the product's base units, refusing ones that do not convert exactly", () => {
    expect(baseUnitsFor("Per lb", "ground_beef")).toBe(16);
    expect(baseUnitsFor("per lb", "eggs")).toBeNull();
    expect(baseUnitsFor("each", "ground_beef")).toBeNull();
    expect(baseUnitsFor("each", "avocados")).toBe(1);
    expect(baseUnitsFor("3 lb bag", "potatoes")).toBe(48);
    expect(baseUnitsFor("dozen", "eggs")).toBe(12);
    expect(baseUnitsFor("per dozen", "eggs")).toBe(12);
    expect(baseUnitsFor("1 lb pkg", "carrots")).toBe(16);
    expect(baseUnitsFor("per lb", "not_a_product")).toBeNull();
  });

  it("reads dates in either format", () => {
    expect(isoDate("12/12/2026")).toBe("2026-12-12");
    expect(isoDate("2026-12-12T00:00:00")).toBe("2026-12-12");
    expect(isoDate("soon")).toBeNull();
  });

  it("finds rows in one section or many", () => {
    expect(collectRows({ results: [{ a: 1 }, { a: 2 }] })).toHaveLength(2);
    expect(collectRows([{ reportSection: "Report Details", results: [{ a: 1 }] }, { reportSection: "Summary", results: [{ b: 1 }] }])).toHaveLength(2);
    expect(collectRows({ stats: { x: 1 } })).toHaveLength(0);
  });

  it("averages regional rows by stores, skips organic and unmatched rows, and accepts other field spellings", () => {
    const week = "12/12/2026";
    const json = [{
      reportSection: "Report Details",
      results: [
        { report_end_date: week, region: "Northeast", commodity: "Beef", item: "Ground Beef 80-89%", price_unit: "Per lb", environment: "Conventional", stores: "300", wtd_avg_price: "4.00" },
        { report_end_date: week, region: "Southeast", commodity: "Beef", item: "Ground Beef 80-89%", price_unit: "Per lb", environment: "Conventional", stores: 100, wtd_avg_price: 5.6 },
        { report_end_date: week, region: "Southeast", commodity: "Beef", item: "Ground Beef 80-89%", price_unit: "Per lb", environment: "Organic", stores: 50, wtd_avg_price: 9.99 },
        { report_end_date: week, region: "Midwest", commodity: "Beef", item: "Liver", price_unit: "Per lb", environment: "Conventional", stores: 40, wtd_avg_price: 3.49 },
        { "Report End Date": week, Region: "Midwest", Commodity: "Eggs", Variety: "Large White", "Price Unit": "dozen", Stores: 200, "Wtd Avg": "2.40" },
      ],
    }];
    const parsed = parseUsdaReport(json, "3228", 1);
    const beef = parsed.rows.find((r) => r.canonicalId === "ground_beef")!;
    expect(beef).toMatchObject({ source: "usda", kind: "advertised", region: "national", period: "2026-12-12", sampleSize: 400, seriesId: "usda:3228:ground_beef" });
    // (4.00 × 300 + 5.60 × 100) / 400 per lb = $4.40/lb = $0.275/oz
    expect(beef.pricePerUnitMicros).toBe(275000);
    expect(parsed.rows.find((r) => r.canonicalId === "eggs")?.pricePerUnitMicros).toBe(200000);
    expect(parsed.skipped.organic).toBe(1);
    expect(parsed.skipped.unmatched).toBe(1);
  });

  it("prefers a national row when the report has one", () => {
    const rows = [
      { report_end_date: "12/12/2026", region: "National", commodity: "Bananas", price_unit: "per lb", stores: 5000, wtd_avg_price: 0.5 },
      { report_end_date: "12/12/2026", region: "Northeast", commodity: "Bananas", price_unit: "per lb", stores: 900, wtd_avg_price: 0.8 },
    ];
    const parsed = parseUsdaReport({ results: rows }, "3324", 1);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].pricePerUnitMicros).toBe(Math.round((0.5 / 16) * 1e6));
  });
});

describe("applying a typical price to a deal", () => {
  const eggs = (name: string, price: number, original?: number) => normalizeDeal({ name, currentPrice: price, originalPrice: original });
  const bench = (dollarsPerUnit: number) => ({ micros: Math.round(dollarsPerUnit * 1e6), source: "BLS" as const, region: "0300", period: "2026-10" });

  it("re-measures savings against the benchmark when the ad printed no regular price", () => {
    const n = eggs("Large Grade A Eggs 12 ct", 2.4);
    const out = applyBenchmarkTypical(n, bench(0.3));
    expect(out.discountPct).toBeCloseTo(1 - 0.2 / 0.3, 4);
    expect(out.dealScore).toBeCloseTo(out.discountPct! * out.matchConfidence, 4);
    expect(out.notes.at(-1)).toMatch(/BLS 0300 2026-10/);
  });

  it("never overrides the store's own printed or learned regular price", () => {
    const printed = eggs("Large Grade A Eggs 12 ct", 2.4, 3.99);
    expect(applyBenchmarkTypical(printed, bench(0.3))).toBe(printed);
    const learned = { ...eggs("Large Grade A Eggs 12 ct", 2.4), historyRegularCents: 399 };
    expect(applyBenchmarkTypical(learned, bench(0.3))).toBe(learned);
  });

  it("ignores a benchmark far from the catalog price (a unit or product mix-up)", () => {
    const n = eggs("Large Grade A Eggs 12 ct", 2.4);
    expect(applyBenchmarkTypical(n, bench(0.9))).toBe(n); // 3× the catalog's $0.29 per egg
    expect(applyBenchmarkTypical(n, null)).toBe(n);
    expect(benchmarkPlausible(150_000, 290_000)).toBe(true);
    expect(benchmarkPlausible(100_000, 290_000)).toBe(false);
  });

  it("swaps plausible benchmarks into the planner catalog and leaves the rest", () => {
    const typical = new Map([["eggs", bench(0.3)], ["milk", bench(0.5)]]);
    const out = catalogWithBenchmarks(catalog, typical);
    expect(out.eggs.baselinePricePerUnitMicros).toBe(300000);
    expect(out.milk.baselinePricePerUnitMicros).toBe(catalog.milk.baselinePricePerUnitMicros); // $0.50/fl oz is 15× typical: refused
    expect(out.bread).toBe(catalog.bread);
    expect(catalogWithBenchmarks(catalog, new Map())).toBe(catalog);
  });
});

describe("benchmark storage and lookup", () => {
  beforeAll(async () => {
    await upsertBenchmarks([
      blsRow("eggs", "0000", RECENT_MONTH, 0.31),
      blsRow("eggs", "0300", RECENT_MONTH, 0.3),
      blsRow("bread", "0000", RECENT_MONTH, 0.15),
      blsRow("butter", "0300", OLD_MONTH, 0.3),
    ]);
  });

  it("prefers the shopper's region, falls back to the U.S. average, and ignores stale months", async () => {
    const tx = await typicalBenchmarks("TX");
    expect(tx.get("eggs")).toMatchObject({ micros: 300000, region: "0300", source: "BLS" });
    expect(tx.get("bread")).toMatchObject({ micros: 150000, region: "0000" });
    expect(tx.has("butter")).toBe(false);
    expect((await typicalBenchmarks("NY")).get("eggs")?.region).toBe("0000");
  });

  it("re-pulling the same month updates the row instead of adding one", async () => {
    await upsertBenchmarks([blsRow("bread", "0000", RECENT_MONTH, 0.16)]);
    const db = await getDb();
    const rows = await db.select().from(schema.benchmarkPrices).where(eq(schema.benchmarkPrices.canonicalId, "bread"));
    expect(rows).toHaveLength(1);
    expect(rows[0].pricePerUnitMicros).toBe(160000);
  });

  it("uses only the newest USDA week, store-weighted across reports", async () => {
    const usda = (slug: string, period: string, dollars: number, stores: number): Row => ({ source: "usda", kind: "advertised", seriesId: `usda:${slug}:bananas`, canonicalId: "bananas", region: "national", period, pricePerUnitMicros: Math.round(dollars * 1e6), rawPrice: dollars, rawUnit: "per lb", rawItem: "Bananas", sampleSize: stores, fetchedAt: Date.now() });
    const thisWeek = dayOf(Date.now() - 3 * DAY);
    const lastWeek = dayOf(Date.now() - 10 * DAY);
    await upsertBenchmarks([usda("3324", thisWeek, 0.03, 300), usda("9999", thisWeek, 0.04, 100), usda("3324", lastWeek, 0.09, 1000), usda("3324", dayOf(Date.now() - 60 * DAY), 0.01, 10)]);
    const sale = await saleBenchmarks(["bananas"]);
    expect(sale.get("bananas")).toMatchObject({ micros: 32500, period: thisWeek, source: "USDA" });
  });

  it("reports counts and switch states for the admin console", async () => {
    const s = await benchmarkStats();
    expect(s.bls.products).toBeGreaterThanOrEqual(3);
    expect(s.bls.collecting).toBe(false);
    expect(s.usingTypical).toBe(false);
  });
});

describe("switches", () => {
  it("does nothing while BENCHMARK_TYPICAL_PRICES and BENCHMARK_SALE_PRICES are off", async () => {
    expect((await typicalIfEnabled("TX")).size).toBe(0);
    expect(await catalogForZip(catalog, "75013")).toBe(catalog);
    expect((await dealBenchmarks(["eggs"], "TX")).size).toBe(0);
  });

  it("shows only what is switched on, and only plausible typical prices", async () => {
    process.env.BENCHMARK_SALE_PRICES = "1";
    let m = await dealBenchmarks(["eggs", "bananas"], "TX");
    expect(m.get("eggs")).toBeUndefined();
    expect(m.get("bananas")?.sale?.source).toBe("USDA");
    process.env.BENCHMARK_TYPICAL_PRICES = "1";
    m = await dealBenchmarks(["eggs", "bananas"], "TX");
    expect(m.get("eggs")?.typical).toMatchObject({ micros: 300000 });
    expect(m.get("bananas")?.typical).toBeNull();
  });

  it("collects nothing without a key, and the cron skips entirely when collection is off", async () => {
    const r = await refreshBenchmarks({ force: true });
    expect(r.map((x) => [x.source, x.status])).toEqual([["bls", "skipped"], ["usda", "skipped"]]);
    expect(await refreshBenchmarksIfDue()).toBeNull();
  });
});

describe("ingestion with BLS typical prices", () => {
  const center = { zip: "75013", lat: 33.11, lng: -96.68, city: "Allen", state: "TX", approximate: false };
  const ad = (externalId: string, source: "pdf" | "demo", items: { externalId: string; name: string; currentPrice: number; originalPrice?: number }[]) => {
    const from = Date.now() - DAY;
    return { source, externalId, chainLabel: "Tom Thumb", title: "Weekly ad", validFrom: from, validTo: from + 7 * DAY, items };
  };
  const deal = async (externalId: string, source = "pdf") => {
    const db = await getDb();
    return (await db.select().from(schema.deals).where(eq(schema.deals.externalId, externalId))).find((r) => r.source === source)!;
  };

  it("measures against the catalog price while the switch is off", async () => {
    await upsertCircular(ad("off-1", "pdf", [{ externalId: "eggs-off", name: "Large Grade A Eggs 12 ct", currentPrice: 2.4 }]), center);
    expect((await deal("eggs-off")).discountPct).toBeCloseTo(1 - 0.2 / 0.29, 3);
  });

  it("measures against the region's BLS average when on, keeping printed regular prices and sample ads as they were", async () => {
    process.env.BENCHMARK_TYPICAL_PRICES = "1";
    await upsertCircular(ad("on-1", "pdf", [
      { externalId: "eggs-on", name: "Large Grade A Eggs 12 ct", currentPrice: 2.4 },
      { externalId: "eggs-printed", name: "Large Grade A Eggs 12 ct", currentPrice: 2.4, originalPrice: 3.99 },
    ]), center);
    await upsertCircular(ad("on-demo", "demo", [{ externalId: "eggs-demo", name: "Large Grade A Eggs 12 ct", currentPrice: 2.4 }]), center);
    expect((await deal("eggs-on")).discountPct).toBeCloseTo(1 - 0.2 / 0.3, 3);
    expect((await deal("eggs-printed")).discountPct).toBeCloseTo(1 - 240 / 399, 3);
    expect((await deal("eggs-demo", "demo")).discountPct).toBeCloseTo(1 - 0.2 / 0.29, 3);
  });
});
