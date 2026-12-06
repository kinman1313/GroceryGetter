import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { extractSizes, pickSize } from "@/lib/normalize/units";
import { parsePrice } from "@/lib/normalize/price";
import { matchCanonical } from "@/lib/normalize/match";
import { normalizeDeal } from "@/lib/normalize";
import { CATALOG } from "@/data/catalog";

describe("unit parsing", () => {
  it("parses simple sizes", () => {
    expect(extractSizes("Kraft Shredded Cheese 8 oz")[0]).toMatchObject({ qty: 8, unit: "oz" });
    expect(extractSizes("Tide Pods 16-oz.")[0]).toMatchObject({ qty: 16, unit: "oz" });
    expect(extractSizes("Chicken Breast 2.5 lb")[0]).toMatchObject({ qty: 40, unit: "oz" });
    expect(extractSizes("Milk 1 Gallon")[0]).toMatchObject({ qty: 128, unit: "floz" });
    expect(extractSizes("Eggs Dozen")[0]).toMatchObject({ qty: 12, unit: "ct" });
    expect(extractSizes("Coke 12 pk 12 fl oz cans")).toEqual(expect.arrayContaining([expect.objectContaining({ qty: 12, unit: "ct" }), expect.objectContaining({ qty: 12, unit: "floz" })]));
    expect(extractSizes("Water 24 x 16.9 oz")[0]).toMatchObject({ unit: "oz" });
    expect(extractSizes("Water 24 x 16.9 oz")[0].qty).toBeCloseTo(405.6, 1);
  });
  it("handles ranges as midpoints with lower confidence", () => {
    const s = extractSizes("H-E-B Deli Crackers 4.4 - 13.1 oz.")[0];
    expect(s.qty).toBeCloseTo(8.75, 2);
    expect(s.confidence).toBeLessThan(1);
    expect(s.rangeMin).toBeCloseTo(4.4);
  });
  it("converts metric", () => {
    expect(extractSizes("Nutella 750 g")[0].qty).toBeCloseTo(26.46, 1);
    expect(extractSizes("Soda 2 L")[0].qty).toBeCloseTo(67.6, 1);
  });
  it("picks count sizes from weight when needed", () => {
    const s = pickSize(extractSizes("Avocados 2 lb bag"), "ct", 150);
    expect(s?.qty).toBe(6);
  });
});

describe("price parsing", () => {
  it("handles 2 for $5", () => {
    const p = parsePrice({ currentPrice: 5, prePriceText: "2 FOR" });
    expect(p.dealType).toBe("multi");
    expect(p.effectiveCents).toBe(250);
    expect(p.qtyRequired).toBe(1);
  });
  it("handles 2/$5 with must-buy", () => {
    const p = parsePrice({ currentPrice: 5, prePriceText: "2/", disclaimer: "Must buy 2" });
    expect(p.effectiveCents).toBe(250);
    expect(p.qtyRequired).toBe(2);
  });
  it("handles BOGO", () => {
    const p = parsePrice({ currentPrice: 6.99, prePriceText: "Buy 1 Get 1 FREE*" });
    expect(p.dealType).toBe("bogo");
    expect(p.effectiveCents).toBe(350);
    expect(p.qtyRequired).toBe(2);
  });
  it("handles BOGO 50% off", () => {
    const p = parsePrice({ currentPrice: 4, saleStory: "BOGO 50% off of equal or lesser value" });
    expect(p.effectiveCents).toBe(300);
  });
  it("handles buy 2 get 1", () => {
    const p = parsePrice({ currentPrice: 3, saleStory: "Buy 2 get 1 FREE!" });
    expect(p.dealType).toBe("buy_x_get_y");
    expect(p.effectiveCents).toBe(200);
    expect(p.qtyRequired).toBe(3);
  });
  it("flags loyalty and coupons and per lb", () => {
    const p = parsePrice({ currentPrice: 1.99, postPriceText: "lb with card", disclaimer: "Limit 4" });
    expect(p.perPound).toBe(true);
    expect(p.dealType).toBe("per_lb");
    expect(p.conditions.loyaltyRequired).toBe(true);
    expect(p.conditions.limit).toBe(4);
    const q = parsePrice({ currentPrice: 2.5, postPriceText: "ea with digital coupon" });
    expect(q.conditions.digitalCouponRequired).toBe(true);
  });
  it("skips case pricing", () => {
    expect(parsePrice({ currentPrice: 1.55, postPriceText: "lb/cs" }).skip).toBe(true);
  });
  it("parses prices embedded in text", () => {
    expect(parsePrice({ currentPrice: null, prePriceText: "3 for $9.99" }).effectiveCents).toBe(333);
    expect(parsePrice({ currentPrice: null, saleStory: "99¢ ea" }).effectiveCents).toBe(99);
  });
});

describe("canonical matching", () => {
  const cases: [string, string | null][] = [
    ["Boneless Skinless Chicken Breasts Family Pack", "chicken_breast"],
    ["Fresh Ground Beef 80% Lean", "ground_beef"],
    ["Large Grade A Eggs 12 ct", "eggs"],
    ["Horizon Organic Whole Milk Gallon", "milk"],
    ["Mission Flour Tortillas 10 ct", "tortillas"],
    ["Round Mangos, or H-E-B Texas Roots Russet Potatoes", "pineapple_mango"],
    ["Hass Avocados", "avocados"],
    ["Tide Laundry Detergent 92 oz", null],
    ["Purina Dog Chow 40 lb", null],
    ["Kraft Macaroni & Cheese Dinner", null],
    ["Jif Creamy Peanut Butter 16 oz", "peanut_butter"],
    ["Reese's Peanut Butter Cups", null],
    ["Fresh Atlantic Salmon Fillets", "salmon"],
    ["Starkist Chunk Light Tuna 5 oz can", "canned_tuna"],
    ["Barilla Pasta 16 oz", "pasta"],
    ["Prego Pasta Sauce 24 oz", "pasta_sauce"],
    ["Hunt's Diced Tomatoes 14.5 oz", "canned_tomatoes"],
    ["Bush's Best Black Beans 15 oz", "canned_beans"],
    ["Sweet Baby Ray's BBQ Sauce 18 oz", "bbq_sauce"],
    ["Honey Nut Cheerios 10.8 oz", "cereal"],
    ["Honeycrisp Apples", "apples"],
    ["Strawberries 1 lb", "berries"],
    ["Breyers Ice Cream 48 oz", "ice_cream"],
    ["Quaker Old Fashioned Oats 42 oz", "oats"],
    ["Land O Lakes Butter Quarters 16 oz", "butter"],
    ["Fresh Express Chopped Salad Kit", "salad_kit"],
    ["Pork Loin Back Ribs", "pork_ribs"],
    ["Boneless Pork Loin Chops", "pork_chops"],
    ["Bud Light 12 pk cans", null],
    ["Coca-Cola 12 pk 12 oz cans", "soda_water"],
    ["Tropicana Orange Juice 52 oz", "juice"],
    ["Chobani Greek Yogurt 5.3 oz cups", "yogurt_cups"],
  ];
  for (const [name, expected] of cases) {
    it(`matches "${name}" -> ${expected}`, () => {
      expect(matchCanonical(name)?.item.id ?? null).toBe(expected);
    });
  }
  it("respects non-food Flipp categories", () => {
    expect(matchCanonical("Chicken Flavor Dog Treats", { flippCategory: "Pet Supplies" })).toBeNull();
  });
});

describe("normalizeDeal end-to-end", () => {
  it("computes unit price and discount for a per-lb chicken deal", () => {
    const d = normalizeDeal({ name: "Boneless Skinless Chicken Breast", currentPrice: 1.99, postPriceText: "lb with card" });
    expect(d.canonicalId).toBe("chicken_breast");
    expect(d.packageQty).toBe(16);
    expect(d.pricePerUnitMicros).toBe(Math.round((1.99 / 16) * 1e6));
    expect(d.discountPct).toBeGreaterThan(0.45);
    expect(d.conditions.loyaltyRequired).toBe(true);
    expect(d.dealScore).toBeGreaterThan(0.3);
  });
  it("computes BOGO effective unit price", () => {
    const d = normalizeDeal({ name: "Barilla Pasta 16 oz", currentPrice: 2.19, prePriceText: "Buy 1 Get 1 FREE" });
    expect(d.priceCents).toBe(110);
    expect(d.qtyRequired).toBe(2);
    expect(d.discountPct).toBeGreaterThan(0.25);
  });
  it("marks non-food", () => {
    const d = normalizeDeal({ name: "Charmin Ultra Soft 12 Mega Rolls", currentPrice: 12.99, flippCategory: "Household Supplies" });
    expect(d.isFood).toBe(false);
    expect(d.canonicalId).toBeNull();
  });
});

describe("real Flipp corpus", () => {
  type Row = { n: string; p: number | null; o: number | null; pre: string | null; post: string | null; s: string | null; m: string; c: string | null };
  const corpus: Row[] = JSON.parse(readFileSync(path.join(__dirname, "fixtures/flipp-corpus.json"), "utf8"));
  it("matches a healthy share of food items and never crashes", () => {
    let food = 0, matched = 0, priced = 0, heavy = 0, implausible = 0;
    for (const row of corpus) {
      const d = normalizeDeal({ name: row.n, currentPrice: row.p, originalPrice: row.o, prePriceText: row.pre, postPriceText: row.post, saleStory: row.s, flippCategory: row.c });
      if (!d.isFood || d.skip) continue;
      food++;
      if (d.canonicalId) {
        matched++;
        if (d.pricePerUnitMicros != null) {
          priced++;
          if ((d.discountPct ?? 0) >= 0.2 && d.matchConfidence >= 0.5) heavy++;
          if ((d.discountPct ?? 0) < -1) implausible++;
        }
      }
    }
    const matchRate = matched / food;
    const pricedRate = priced / Math.max(1, matched);
    // Guard rails: these are measured on the committed fixture; regressions should fail loudly.
    expect(food).toBeGreaterThan(3000);
    expect(matchRate).toBeGreaterThan(0.4);
    expect(pricedRate).toBeGreaterThan(0.8);
    expect(heavy).toBeGreaterThan(300);
    expect(implausible / Math.max(1, priced)).toBeLessThan(0.08);
  });
  it("every catalog item has a valid baseline and nutrition", () => {
    for (const c of CATALOG) {
      expect(c.baselinePricePerUnit).toBeGreaterThan(0);
      expect(c.nutritionPer100g.kcal).toBeGreaterThanOrEqual(0);
      expect(c.gramsPerBaseUnit).toBeGreaterThan(0);
    }
  });
});
