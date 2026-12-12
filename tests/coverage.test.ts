import { afterEach, describe, expect, it, vi } from "vitest";
import { parsePrice, regularFromAdText } from "@/lib/normalize/price";
import { normalizeDeal, sizeFromFinePrint, storeRegularCents } from "@/lib/normalize";
import { pickSize, extractSizes } from "@/lib/normalize/units";
import { CATALOG } from "@/data/catalog";
import { cleanFinePrint, dedupeAcrossFlyers, enrichFlippSizes, selectFlyers, MAX_FLYERS_PER_MERCHANT, type FlippFlyer } from "@/lib/ingest/flipp";
import { krogerChain } from "@/lib/ingest/kroger";
import { applyShelfRegular, indexShelf, shelfPriceFrom } from "@/lib/prices/shelf";
import { coverageReport } from "@/lib/ingest/coverage";
import type { RawCircular } from "@/lib/ingest/types";

const cat = (id: string) => CATALOG.find((c) => c.id === id)!;

describe("regular price stated in the ad's words", () => {
  const base = { pre: "", post: "", story: "", disc: "", printed: 299, dealType: "regular" as const };
  it("reads 'Reg. $X' / 'was $X'", () => {
    expect(regularFromAdText({ ...base, disc: "Reg. $3.99 each" })).toMatchObject({ cents: 399 });
    expect(regularFromAdText({ ...base, story: "Was $4.49" })).toMatchObject({ cents: 449 });
  });
  it("derives it from a percent off or a dollar saving next to the sale price", () => {
    expect(regularFromAdText({ ...base, story: "-25%" })).toMatchObject({ cents: 399 });
    expect(regularFromAdText({ ...base, pre: "25% off" })).toMatchObject({ cents: 399 });
    expect(regularFromAdText({ ...base, story: "SAVE $1.00" })).toMatchObject({ cents: 399 });
  });
  it("uses a buy-one-get-one's printed price as the price of one", () => {
    expect(regularFromAdText({ ...base, dealType: "bogo" })).toMatchObject({ cents: 299 });
  });
  it("leaves hedged wording alone", () => {
    expect(regularFromAdText({ ...base, story: "SAVE UP TO $2" })).toBeNull();
    expect(regularFromAdText({ ...base, story: "Save $1 with digital coupon" })).toBeNull();
    expect(regularFromAdText({ ...base, story: "-10% when you buy 4" })).toBeNull();
    expect(regularFromAdText({ ...base, story: "25% off any 6 bottles" })).toBeNull();
    expect(regularFromAdText({ ...base, story: "Sale" })).toBeNull();
    expect(regularFromAdText({ ...base, dealType: "multi", story: "Save $1" })).toBeNull();
  });
  it("feeds parsePrice only when the ad's price field carries the price", () => {
    const lidl = parsePrice({ currentPrice: 1.49, saleStory: "-25%", postPriceText: "/pk." });
    expect(lidl.originalCents).toBe(199);
    // Publix BOGO with no price: the "save up to" figure is an upper bound, never a regular price.
    const publix = parsePrice({ currentPrice: null, prePriceText: "Buy 1 Get 1 FREE*", saleStory: "SAVE UP TO $4.02" });
    expect(publix.originalCents).toBeNull();
    const bogo = parsePrice({ currentPrice: 3.49, saleStory: "BUY 1 GET 1 FREE" });
    expect(bogo.originalCents).toBe(349);
    expect(storeRegularCents(bogo.effectiveCents, bogo.originalCents)).toBe(349);
  });
  it("a printed 'was' price always wins", () => {
    expect(parsePrice({ currentPrice: 2.99, originalPrice: 4.99, saleStory: "-25%" }).originalCents).toBe(499);
  });
});

describe("package size from fine print", () => {
  it("uses the description when the name has no size", () => {
    const without = normalizeDeal({ name: "Barilla Pasta", currentPrice: 1.25 });
    expect(without.notes).toContain("size assumed");
    const withFine = normalizeDeal({ name: "Barilla Pasta", currentPrice: 1.25, sizeText: "12-16 oz Selected Varieties" });
    expect(withFine.notes).not.toContain("size assumed");
    expect(withFine.packageQty).toBeCloseTo(14, 1);
  });
  it("the name's own size wins", () => {
    expect(normalizeDeal({ name: "Barilla Pasta 16 oz", currentPrice: 1.25, sizeText: "12 oz" }).packageQty).toBe(16);
  });
  it("ignores money and dates, and fine print naming conflicting sizes", () => {
    expect(sizeFromFinePrint("$20 savings valid 12/01/26 through 12/31/26", cat("sugar"))).toBeNull();
    expect(sizeFromFinePrint("2 lb or Kroger Peanuts, 12 oz; Select Varieties", cat("sugar"))).toBeNull();
    expect(sizeFromFinePrint("5 Lb.", cat("flour"))).toMatchObject({ qty: 80, unit: "oz" });
  });
  it("multiplies multipacks also when ounces stand in for fluid ounces", () => {
    const s = pickSize(extractSizes("SABORES SELECTOS 20 PACK 12 OZ. / CANS"), "floz", 30);
    expect(s?.qty).toBe(240);
  });
  it("keeps only size-bearing fine print", () => {
    expect(cleanFinePrint("Select Varieties")).toBe("");
    expect(cleanFinePrint("  15.5 oz.,   Select Varieties ")).toBe("15.5 oz., Select Varieties");
    expect(cleanFinePrint(null)).toBe("");
  });
});

const flyer = (id: number, merchantId: number, merchant: string, from: string, to: string, categories = ["All Flyers", "Groceries"]): FlippFlyer =>
  ({ id, flyer_run_id: id, merchant, merchant_id: merchantId, name: `${merchant} ad`, valid_from: from, valid_to: to, categories });

describe("choosing flyers", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  it("keeps every live run of a merchant (main + specialty ad) and skips next week's preview", () => {
    const out = selectFlyers([
      flyer(1, 10, "Albertsons", "2026-12-09", "2026-12-15"),
      flyer(2, 10, "Albertsons", "2026-12-09", "2026-12-15"),
      flyer(3, 10, "Albertsons", "2026-12-16", "2026-12-22"),
    ], now);
    expect(out.map((f) => f.id).sort()).toEqual([1, 2]);
  });
  it("uses a preview when nothing from the merchant is live yet", () => {
    expect(selectFlyers([flyer(4, 11, "ALDI", "2026-12-16", "2026-12-22")], now).map((f) => f.id)).toEqual([4]);
  });
  it("includes known grocers Flipp files elsewhere, but never non-grocery merchants", () => {
    const out = selectFlyers([
      flyer(5, 12, "Sam's Club", "2026-12-10", "2026-12-16", ["All Flyers", "General Merchandise"]),
      flyer(6, 13, "Home Depot", "2026-12-10", "2026-12-16", ["All Flyers", "Home & Garden"]),
      flyer(7, 14, "Some Boutique", "2026-12-10", "2026-12-16", ["All Flyers", "Fashion"]),
    ], now);
    expect(out.map((f) => f.id)).toEqual([5]);
  });
  it("takes every merchant's main ad before any second ad, and caps the total", () => {
    const many = Array.from({ length: 6 }, (_, i) => [
      flyer(100 + i, 200 + i, `Grocer ${i}`, "2026-12-09", "2026-12-15"),
      flyer(300 + i, 200 + i, `Grocer ${i}`, "2026-12-09", "2026-12-14"),
    ]).flat();
    const out = selectFlyers(many, now, 8);
    expect(out).toHaveLength(8);
    expect(out.slice(0, 6).every((f) => f.id < 300)).toBe(true);
    expect(MAX_FLYERS_PER_MERCHANT).toBeGreaterThanOrEqual(2);
  });
  it("prefers a dollar store's grocery ad last", () => {
    const out = selectFlyers([flyer(8, 15, "Dollar General", "2026-12-06", "2026-12-13"), flyer(9, 16, "Publix", "2026-12-10", "2026-12-16")], now);
    expect(out.map((f) => f.id)).toEqual([9, 8]);
  });
  it("dedupes an item that runs in two of a merchant's ads", () => {
    const item = (id: string, name: string, price: number) => ({ externalId: id, name, currentPrice: price });
    const c = (id: string, items: ReturnType<typeof item>[]): RawCircular => ({ source: "flipp", externalId: id, chainLabel: "Albertsons", title: "", validFrom: 0, validTo: 1, flippMerchantId: 10, items });
    const out = dedupeAcrossFlyers([c("1", [item("a", "Goya Beans", 1), item("b", "Milk", 3)]), c("2", [item("c", "Goya  beans", 1), item("d", "Eggs", 2)])]);
    expect(out[1].items.map((i) => i.externalId)).toEqual(["d"]);
  });
});

describe("Flipp size lookups", () => {
  afterEach(() => vi.unstubAllGlobals());
  const circ = (): RawCircular[] => [{
    source: "flipp", externalId: "f", chainLabel: "Safeway", title: "", validFrom: 0, validTo: 1,
    items: [
      { externalId: "1", name: "Barilla Pasta", currentPrice: 1.25 },
      { externalId: "2", name: "Barilla Pasta 16 oz", currentPrice: 1.25 },
      { externalId: "3", name: "Goya Beans", currentPrice: 1 },
      { externalId: "4", name: "Tide Pods", currentPrice: 9.99 },
    ],
  }];
  it("looks up only matched food items with no size, reusing what earlier runs found", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ item: { description: "12-16 oz Selected Varieties" } }), { status: 200 });
    }));
    const c = circ();
    const r = await enrichFlippSizes(c, new Map([["3", "15.5 oz"]]));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("/items/1");
    expect(r).toMatchObject({ looked: 1, found: 1, cached: 1 });
    expect(c[0].items[0].sizeText).toBe("12-16 oz Selected Varieties");
    expect(c[0].items[2].sizeText).toBe("15.5 oz");
    expect(c[0].items[1].sizeText).toBeUndefined();
  });
  it("leaves the item for a later run when a lookup fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    const c = circ();
    const r = await enrichFlippSizes(c, new Map());
    expect(r.looked).toBe(0);
    expect(c[0].items[0].sizeText).toBeUndefined();
  });
});

describe("Kroger shelf prices", () => {
  it("maps Kroger's location chain codes to banners", () => {
    expect(krogerChain("FRED").slug).toBe("fred_meyer");
    expect(krogerChain("HART").slug).toBe("harris_teeter");
    expect(krogerChain("KINGSOOPERS").slug).toBe("king_soopers");
    expect(krogerChain("KROGER").slug).toBe("kroger");
    expect(krogerChain("Ralphs").slug).toBe("ralphs");
  });
  it("records a shelf price only for a matched listing that states its size", () => {
    expect(shelfPriceFrom("kroger", "Barilla Spaghetti Pasta, 16 oz", 1.89)).toMatchObject({ canonicalId: "pasta", packageQty: 16, packageUnit: "oz" });
    expect(shelfPriceFrom("kroger", "Barilla Spaghetti Pasta", 1.89)).toBeNull();
    expect(shelfPriceFrom("kroger", "Tide Pods, 42 ct", 13.99)).toBeNull();
    expect(shelfPriceFrom("kroger", "Barilla Spaghetti Pasta, 16 oz", 0)).toBeNull();
  });
  const shelf = indexShelf([shelfPriceFrom("kroger", "Barilla Spaghetti Pasta, 16 oz", 2.0)!]);
  it("measures a same-banner ad deal against the shelf price", () => {
    const n = normalizeDeal({ name: "Barilla Pasta 16 oz", currentPrice: 1.0, postPriceText: "with card" });
    const out = applyShelfRegular(n, "kroger", shelf);
    expect(out.originalPriceCents).toBe(200);
    expect(out.discountPct).toBeCloseTo(0.5, 3);
    expect(out.notes.some((x) => x.includes("store shelf price"))).toBe(true);
  });
  it("never for another chain, a different size band, an assumed size, or when the ad printed its own", () => {
    const n = normalizeDeal({ name: "Barilla Pasta 16 oz", currentPrice: 1.0 });
    expect(applyShelfRegular(n, "safeway", shelf)).toBe(n);
    const big = normalizeDeal({ name: "Barilla Pasta 48 oz", currentPrice: 3.0 });
    expect(applyShelfRegular(big, "kroger", shelf)).toBe(big);
    const assumed = normalizeDeal({ name: "Barilla Pasta", currentPrice: 1.0 });
    expect(applyShelfRegular(assumed, "kroger", shelf)).toBe(assumed);
    const printed = normalizeDeal({ name: "Barilla Pasta 16 oz", currentPrice: 1.0, originalPrice: 1.5 });
    expect(applyShelfRegular(printed, "kroger", shelf)).toBe(printed);
    const pricier = normalizeDeal({ name: "Barilla Pasta 16 oz", currentPrice: 2.5 });
    expect(applyShelfRegular(pricier, "kroger", shelf)).toBe(pricier);
  });
});

describe("coverage report", () => {
  it("counts matched food deals, stated sizes and store regular prices per chain", () => {
    const r = coverageReport("75013", [{
      source: "flipp", externalId: "x", chainLabel: "Kroger", title: "", validFrom: 0, validTo: 1,
      items: [
        { externalId: "1", name: "Barilla Pasta 16 oz", currentPrice: 1.0 },
        { externalId: "2", name: "Barilla Pasta", currentPrice: 1.0, originalPrice: 1.5 },
        { externalId: "3", name: "Tide Pods", currentPrice: 9.99 },
      ],
    }], [shelfPriceFrom("kroger", "Barilla Spaghetti Pasta, 16 oz", 2.0)!]);
    expect(r).toMatchObject({ chains: 1, items: 3, food: 2, matched: 2, sizeKnown: 1, withRegular: 2 });
    expect(r.regularPct).toBe(100);
  });
});

describe("ingestion source order", () => {
  it("runs Kroger before Flipp whatever order the admin picked", async () => {
    const { orderSources } = await import("@/lib/ingest/pipeline");
    expect(orderSources(["flipp", "kroger"])).toEqual(["kroger", "flipp"]);
    expect(orderSources(["demo", "flipp", "kroger", "flipp"])).toEqual(["kroger", "flipp", "demo"]);
  });

  it("files Flipp's Kroger ad under the same chain as the Kroger API shelf prices", async () => {
    const { resolveChain } = await import("@/lib/ingest/chains");
    expect(resolveChain("Kroger").slug).toBe(krogerChain("KROGER").slug);
  });
});
