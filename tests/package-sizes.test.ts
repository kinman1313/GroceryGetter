import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "gg-sizes-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

const { normalizeDeal } = await import("@/lib/normalize");
const { extractSizes, unrecognizedSizeToken } = await import("@/lib/normalize/units");
const { buildShoppingList } = await import("@/lib/planner/list");
const { bestDealsByChain, buildPriceIndex } = await import("@/lib/planner/pricing");
const { staticCatalog, staticRecipes, demoMarket } = await import("./helpers");
const { solvePlan } = await import("@/lib/planner/solver");

const size = (name: string, price = 6) => { const n = normalizeDeal({ name, currentPrice: price } as never); return { id: n.canonicalId, qty: n.packageQty, unit: n.packageUnit, perUnit: n.pricePerUnitMicros }; };

describe("hamburger patties and other counted meat: the printed weight is the package's total", () => {
  it("does not multiply the count by the package weight", () => {
    expect(size("Jack's Hamburger Patties 8 ct 2 lb", 9.99)).toMatchObject({ qty: 32, unit: "oz" });
    expect(size("Hamburger Patties 12 ct 3 lb", 12.99)).toMatchObject({ qty: 48, unit: "oz" });
    expect(size("Chicken Nuggets 24 ct 32 oz", 7.99)).toMatchObject({ qty: 32, unit: "oz" });
    expect(size("Chicken Breast 2 ct 3 lb", 9)).toMatchObject({ qty: 48, unit: "oz" });
  });
  it("still multiplies when the weight is one piece", () => {
    expect(size("Angus Beef Patties 1/3 lb 4 ct", 8.99)).toMatchObject({ qty: 21.333, unit: "oz" });
    expect(size("Angus Beef Patties 4 ct 6 oz", 8.99)).toMatchObject({ qty: 24, unit: "oz" });
  });
  it("reads 1/3 lb as a third of a pound and leaves 6/12 oz as six packs of twelve ounces", () => {
    expect(extractSizes("Patties 1/3 lb")[0].qty).toBeCloseTo(5.333, 2);
    expect(extractSizes("Cereal 6/12 oz")[0].qty).toBe(72);
  });
  it("keeps cans and bottles as count × size", () => {
    expect(size("Coca-Cola 12 fl oz 12 pack", 6.99)).toMatchObject({ qty: 144, unit: "floz" });
  });
});

describe("rice sold in 'onz'", () => {
  it("reads onz as ounces", () => {
    expect(size("Mahatma Long Grain White Rice 32 onz", 2.99)).toMatchObject({ id: "rice", qty: 32, unit: "oz" });
    expect(extractSizes("Rice 5 onzas")[0].qty).toBe(5);
    expect(extractSizes("Arroz 2 libras")[0].qty).toBe(32);
  });
  it("never invents the typical package size for a size it cannot read", () => {
    const n = normalizeDeal({ name: "Mahatma Long Grain White Rice 32 ozz", currentPrice: 2.99 } as never);
    expect(n.packageQty).toBeNull();
    expect(n.pricePerUnitMicros).toBeNull();
    expect(n.notes.join(" ")).toMatch(/size not recognized/);
    expect(unrecognizedSizeToken("Rice 5 lb")).toBeNull();
    expect(unrecognizedSizeToken("Cheese 2 for $5")).toBeNull();
    expect(unrecognizedSizeToken("Salsa 16 oz 3 inch")).toBeNull();
  });
  it("does not mistake ordinary words after numbers for a size (real ad names)", () => {
    for (const n of ["Thousand Hills 90/10 Grass-fed Ground Beef", "U.S. #1 Russet Potatoes", "40-50 HO White Shrimp", "Shochu Potato Satsuma 3var.", "Tea Gift Collection, 4 Tins, 80 Total Plant Based Pyramid Bags", "Kellogg's Cracker Collection, Variety Pack, 13-stacks", "Smoked Sausage 12 oz. or Pods 12 ct."]) expect(unrecognizedSizeToken(n), n).toBeNull();
    expect(unrecognizedSizeToken("Rice 5 ozz")).not.toBeNull();
  });
  it("reads a truncated '24 fo' as fluid ounces and 'ozs' as ounces", () => {
    expect(extractSizes("Claussen Kosher Dill Pickle Spears Jar, 24 fo")[0]).toMatchObject({ qty: 24, unit: "floz" });
    expect(extractSizes("Rice 32 ozs")[0]).toMatchObject({ qty: 32, unit: "oz" });
  });
});

const catalog = staticCatalog();
const potatoDeal = (over: Record<string, unknown> = {}) => ({
  id: "d1", source: "flipp", chainSlug: "jewel", chainName: "Jewel", canonicalId: "potatoes", rawName: "Russet Potatoes 5 lb bag", dealType: "regular", priceCents: 399, packageQty: 80, packageUnit: "oz",
  pricePerUnitMicros: 49_875, discountPct: 0.3, qtyRequired: 1, conditions: {}, matchConfidence: 0.9, imageUrl: null, status: "active", ...over,
}) as never as import("@/lib/planner/types").PlanDeal;
const store = { id: "s1", chainSlug: "jewel", chainName: "Jewel", name: "Jewel", distanceMiles: 1, loyaltyProgram: null, locationPrecision: "exact", source: "x" } as never as import("@/lib/planner/types").PlanStore;
const slotNeeding = (id: string, oz: number) => ({
  dayIndex: 0, mealType: "dinner", servings: 1, costCents: 0, retailCents: 0, dealCoveragePct: 0, why: "", macrosPerServing: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  recipe: { id: "t", name: "t", emoji: "", description: "", cuisine: "x", mealType: "dinner", servings: 1, prepMinutes: 1, cookMinutes: 1, dietTags: [], instructions: [], ingredients: [{ canonicalId: id, qty: oz, optional: false, note: null }] },
}) as never as import("@/lib/planner/types").PlannedSlot;
const lineFor = (deals: import("@/lib/planner/types").PlanDeal[], id: string, oz: number) => {
  const prices = buildPriceIndex(catalog, [store], bestDealsByChain(deals, []), []);
  return buildShoppingList([slotNeeding(id, oz)], catalog, prices, {}, [store]).find((l) => l.canonicalId === id)!;
};

describe("bagged produce is bought as whole bags", () => {
  it("charges the whole 5 lb bag for 1.25 lb of potatoes", () => {
    const l = lineFor([potatoDeal()], "potatoes", 20);
    expect(l.qty).toBe(1);
    expect(l.estPriceCents).toBe(399);
    expect(l.unitLabel).toMatch(/pkg/);
  });
  it("buys two bags when the recipes need more than one", () => {
    const l = lineFor([potatoDeal()], "potatoes", 100);
    expect(l.qty).toBe(2);
    expect(l.estPriceCents).toBe(798);
  });
  it("still charges loose per-pound produce by the quarter pound", () => {
    const l = lineFor([potatoDeal({ rawName: "Russet Potatoes /lb", dealType: "per_lb", priceCents: 79, packageQty: 16, pricePerUnitMicros: 49_375 })], "potatoes", 20);
    expect(l.unitLabel).toBe("lb");
    expect(l.qty).toBe(1.25);
  });
  it("with no ad, bagged items round up to a whole typical bag; unbagged ones stay by weight", () => {
    const bag = lineFor([], "potatoes", 20);
    expect(bag.unitLabel).toMatch(/pkg/);
    expect(bag.qty).toBe(1);
    const loose = lineFor([], "tomatoes", 20);
    expect(loose.unitLabel).toBe("lb");
  });
});

describe("the hard cap is checked against whole-package register totals", () => {
  const base = { days: 7, mealsPerDay: 3, householdSize: 2, budgetCents: 12000, dietTags: [], allergens: [], dislikes: [], macroTargets: { calories: 2100, proteinG: 116, carbsG: 252, fatG: 70 }, maxStores: 2, maxPrepMinutes: 45, radiusMiles: 5, zip: "60614", hardCap: true };
  const { deals, stores } = demoMarket("60614");
  for (const seed of [1, 2, 3]) {
    it(`seed ${seed}: the total is the sum of whole-package lines and is under the cap`, () => {
      const r = solvePlan({ constraints: base as never, catalog, recipes: staticRecipes(), deals, stores, pantry: {}, sponsorships: [], seed });
      expect(r.totalCents).toBe(r.list.reduce((s, l) => s + l.estPriceCents, 0));
      expect(r.totalCents).toBeLessThanOrEqual(base.budgetCents);
      for (const l of r.list.filter((x) => /pkg/.test(x.unitLabel))) expect(Number.isInteger(l.qty)).toBe(true);
    });
  }
});
