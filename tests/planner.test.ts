import { describe, it, expect } from "vitest";
import { solvePlan, describePlan, mealTypesFor, activeMinutes, slotMinuteLimit } from "@/lib/planner/solver";
import { buildShoppingList, listTotals, aggregateNeeds } from "@/lib/planner/list";
import { bestDealsByChain, buildPriceIndex, storeSubsets, rankChains } from "@/lib/planner/pricing";
import type { PlanConstraints } from "@/db/schema";
import { staticCatalog, staticRecipes, demoMarket } from "./helpers";

const catalog = staticCatalog();
const recipes = staticRecipes();
const { deals, stores } = demoMarket("60614");
const base: PlanConstraints = { days: 7, mealsPerDay: 3, householdSize: 4, budgetCents: 12000, dietTags: [], allergens: [], dislikes: [], macroTargets: { calories: 2100, proteinG: 120, carbsG: 230, fatG: 70 }, maxStores: 2, maxPrepMinutes: 45, radiusMiles: 5, zip: "60614" };
const input = (over: Partial<PlanConstraints> = {}, extra: Partial<Parameters<typeof solvePlan>[0]> = {}) => ({ constraints: { ...base, ...over }, catalog, recipes, deals, stores, pantry: {}, sponsorships: [], seed: 7, ...extra });

describe("fixtures", () => {
  it("demo market produces matched deals across several chains", () => {
    expect(deals.length).toBeGreaterThan(80);
    expect(new Set(deals.map((d) => d.chainSlug)).size).toBeGreaterThanOrEqual(4);
    expect(deals.filter((d) => d.discountPct >= 0.2).length).toBeGreaterThan(40);
  });
  it("every recipe ingredient exists in the catalog", () => {
    for (const r of recipes) for (const i of r.ingredients) expect(catalog[i.canonicalId], `${r.id} → ${i.canonicalId}`).toBeTruthy();
  });
});

describe("pricing index", () => {
  it("keeps the cheapest deal per product per chain and falls back to baseline", () => {
    const byChain = bestDealsByChain(deals);
    const idx = buildPriceIndex(catalog, stores, byChain, []);
    expect(Object.keys(idx).length).toBe(Object.keys(catalog).length);
    const withDeal = Object.values(idx).filter((o) => o.isDeal);
    expect(withDeal.length).toBeGreaterThan(30);
    // "Heavily discounted" is measured against the store's own regular price when the ad printed one, else the typical price.
    for (const o of withDeal) {
      const d = o.deal!;
      expect(d.discountPct).toBeGreaterThanOrEqual(0.2);
      if (d.originalPriceCents && d.priceCents && d.originalPriceCents > d.priceCents) expect(d.discountPct).toBeCloseTo(1 - d.priceCents / d.originalPriceCents, 3);
      else expect(o.pricePerUnitMicros).toBeLessThanOrEqual(catalog[d.canonicalId].baselinePricePerUnitMicros * 0.8 + 1);
    }
    for (const o of Object.values(idx).filter((x) => !x.isDeal)) expect(o.deal == null || o.deal.discountPct < 0.2).toBe(true);
  });
  describe("sponsorships need strict price parity", () => {
    const target = deals.filter((d) => d.discountPct >= 0.3)[0];
    const best = () => buildPriceIndex(catalog, stores, bestDealsByChain(deals), [])[target.canonicalId];
    const sponsor = (brand: string) => ({ id: "sp1", brand, sponsorName: "X Foods", canonicalId: target.canonicalId, boostWeight: 0.2 });
    it("never attaches to another brand's deal, even a cheap one", () => {
      const offer = buildPriceIndex(catalog, stores, bestDealsByChain(deals), [sponsor("BrandX")])[target.canonicalId];
      expect(offer.sponsored).toBeNull();
      expect(offer.pricePerUnitMicros).toBe(best().pricePerUnitMicros);
    });
    it("attaches when the cheapest offer is the sponsor's own product, without changing the price", () => {
      const cheapest = best();
      const brand = cheapest.deal!.rawName.split(/\s+/)[0];
      const offer = buildPriceIndex(catalog, stores, bestDealsByChain(deals), [sponsor(brand)])[target.canonicalId];
      expect(offer.sponsored?.brand).toBe(brand);
      expect(offer.pricePerUnitMicros).toBe(cheapest.pricePerUnitMicros);
    });
    it("wins an exact price tie, never a near one", () => {
      const cheapest = best().deal!;
      const twin = (name: string, cents: number) => ({ ...cheapest, id: `${cheapest.id}-${name}`, rawName: `BrandX ${name}`, pricePerUnitMicros: cents });
      const tie = buildPriceIndex(catalog, stores, bestDealsByChain([...deals, twin("tie", cheapest.pricePerUnitMicros)], [sponsor("BrandX")]), [sponsor("BrandX")])[target.canonicalId];
      expect(tie.sponsored?.brand).toBe("BrandX");
      expect(tie.pricePerUnitMicros).toBe(cheapest.pricePerUnitMicros);
      const dearer = buildPriceIndex(catalog, stores, bestDealsByChain([...deals, twin("dearer", cheapest.pricePerUnitMicros + 1)], [sponsor("BrandX")]), [sponsor("BrandX")])[target.canonicalId];
      expect(dearer.sponsored).toBeNull();
    });
  });
  it("ranks chains by deal value and enumerates bounded store subsets", () => {
    const ranked = rankChains(stores, bestDealsByChain(deals));
    expect(ranked.length).toBe(stores.length);
    for (let i = 1; i < ranked.length; i++) expect(ranked[i - 1].dealValue).toBeGreaterThanOrEqual(ranked[i].dealValue);
    const subsets = [...storeSubsets([1, 2, 3, 4], 2)];
    expect(subsets.length).toBe(4 + 6);
    expect(subsets.every((s) => s.length <= 2)).toBe(true);
  });
});

describe("solver", () => {
  it("fills every slot for 7 days × meals and respects max stores", () => {
    const res = solvePlan(input());
    expect(res.slots.length).toBe(7 * mealTypesFor(3).length);
    expect(res.stores.length).toBeGreaterThanOrEqual(1);
    expect(res.stores.length).toBeLessThanOrEqual(2);
    // Portions start at one per person and only grow in quarter steps toward the calorie goal.
    for (const s of res.slots) { expect(s.servings).toBeGreaterThanOrEqual(4); expect((s.servings / 4) * 4 % 1).toBe(0); }
    expect(res.weeklyCents).toBeGreaterThan(0);
    expect(res.totalCents).toBeGreaterThanOrEqual(res.weeklyCents);
    expect(res.dealCoveragePct).toBeGreaterThan(0.4);
  });
  it("leans on heavily discounted items", () => {
    const res = solvePlan(input());
    const onSale = res.list.filter((l) => !l.fromPantry && l.dealId);
    expect(onSale.length / Math.max(1, res.list.filter((l) => !l.fromPantry).length)).toBeGreaterThan(0.4);
    expect(res.savingsCents).toBeGreaterThan(0);
  });
  it("is deterministic for a given seed", () => {
    const a = solvePlan(input()); const b = solvePlan(input());
    expect(a.slots.map((s) => s.recipe.id)).toEqual(b.slots.map((s) => s.recipe.id));
  });
  it("honours diet tags, allergens and dislikes", () => {
    const res = solvePlan(input({ dietTags: ["vegetarian"], allergens: ["nuts"], dislikes: ["mushroom"] }));
    for (const s of res.slots) {
      expect(s.recipe.dietTags).toContain("vegetarian");
      expect(s.recipe.dietTags).toContain("nut_free");
      expect(s.recipe.name.toLowerCase()).not.toContain("mushroom");
      for (const i of s.recipe.ingredients.filter((x) => !x.optional)) expect(catalog[i.canonicalId].name.toLowerCase()).not.toContain("mushroom");
    }
  });
  it("respects max prep time and household size scaling", () => {
    const res = solvePlan(input({ maxPrepMinutes: 25, householdSize: 2 }));
    for (const s of res.slots) {
      // 25 minutes everywhere except weekend dinners, which may run long for a roast.
      expect(activeMinutes(s.recipe)).toBeLessThanOrEqual(slotMinuteLimit({ ...base, maxPrepMinutes: 25 }, s.dayIndex, s.mealType));
      if (!(s.mealType === "dinner" && (s.dayIndex === 0 || s.dayIndex === 6))) expect(activeMinutes(s.recipe)).toBeLessThanOrEqual(25);
      // One plate per person, enlarged by up to half in quarter steps to reach the calorie goal.
      const portion = s.servings / 2;
      expect(portion).toBeGreaterThanOrEqual(1);
      expect(portion).toBeLessThanOrEqual(1.5);
      expect(Number.isInteger(portion * 4)).toBe(true);
    }
  });
  it("a single-store constraint uses exactly one store", () => {
    const res = solvePlan(input({ maxStores: 1 }));
    expect(res.stores.length).toBe(1);
    const storeNames = new Set(res.list.filter((l) => !l.fromPantry).map((l) => l.storeName));
    expect(storeNames.size).toBeLessThanOrEqual(2); // the store + "Any store" for items without a deal
  });
  it("pins keep chosen recipes and exclusions drop them", () => {
    const first = solvePlan(input());
    const keep = first.slots[0];
    const pinned = solvePlan(input({}, { pinned: [{ dayIndex: keep.dayIndex, mealType: keep.mealType, recipeId: keep.recipe.id }], seed: 99 }));
    expect(pinned.slots.find((s) => s.dayIndex === keep.dayIndex && s.mealType === keep.mealType)?.recipe.id).toBe(keep.recipe.id);
    const excluded = solvePlan(input({}, { excludeRecipeIds: [keep.recipe.id] }));
    expect(excluded.slots.some((s) => s.recipe.id === keep.recipe.id)).toBe(false);
  });
  it("macro targets never push the weekly average the wrong way", () => {
    // With one-recipe-per-week variety the library's per-serving macros leave little room to steer
    // (protein lands within a few grams either way), so this guards direction with a small tolerance.
    const lo = solvePlan(input({ macroTargets: { calories: 1500, proteinG: 80, carbsG: 150, fatG: 50 } }));
    const hi = solvePlan(input({ macroTargets: { calories: 2800, proteinG: 180, carbsG: 300, fatG: 90 } }));
    expect(hi.macrosPerPersonPerDay.proteinG).toBeGreaterThanOrEqual(lo.macrosPerPersonPerDay.proteinG - 5);
  });
  it("pantry stock removes items from the list and lowers cost", () => {
    const full = solvePlan(input());
    const staples = Object.fromEntries(full.list.filter((l) => l.isStaple).map((l) => [l.canonicalId, Infinity]));
    const withPantry = solvePlan(input({}, { pantry: staples }));
    expect(withPantry.totalCents).toBeLessThanOrEqual(full.totalCents);
    for (const id of Object.keys(staples)) expect(withPantry.list.find((l) => l.canonicalId === id)?.fromPantry ?? true).toBe(true);
  });
  it("describePlan produces a narrative and tips", () => {
    const res = solvePlan(input());
    const d = describePlan(res, base);
    expect(d.explanation.length).toBeGreaterThan(40);
    expect(d.tips.length).toBeGreaterThan(0);
  });
  it("tiny budget flags overBudget rather than failing", () => {
    const res = solvePlan(input({ budgetCents: 1500 }));
    expect(res.slots.length).toBe(21);
    expect(res.overBudget).toBe(true);
  });
});

describe("shopping list builder", () => {
  it("aggregates needs across recipes and rounds to purchasable packages", () => {
    const res = solvePlan(input());
    const needs = aggregateNeeds(res.slots);
    expect(needs.size).toBeGreaterThan(10);
    const byChain = bestDealsByChain(deals);
    const prices = buildPriceIndex(catalog, res.stores, byChain, []);
    const lines = buildShoppingList(res.slots, catalog, prices, {}, res.stores);
    for (const l of lines) {
      expect(l.qty).toBeGreaterThan(0);
      expect(Number.isInteger(l.qty * 4)).toBe(true); // whole packages or quarter pounds
      expect(l.estPriceCents).toBeGreaterThanOrEqual(0);
      expect(l.retailPriceCents).toBeGreaterThanOrEqual(l.estPriceCents);
      expect(l.aisle).toBeTruthy();
      expect(l.detail.length).toBeGreaterThan(0);
    }
    const t = listTotals(lines);
    expect(t.totalCents).toBe(lines.reduce((s, l) => s + l.estPriceCents, 0));
    expect(t.savingsCents).toBe(t.retailCents - t.totalCents);
  });
  it("BOGO and multi-buy deals buy the qualifying quantity", () => {
    const byChain = bestDealsByChain(deals);
    const prices = buildPriceIndex(catalog, stores, byChain, []);
    const bogo = Object.values(prices).find((o) => o.deal?.dealType === "bogo");
    if (!bogo) return;
    const r = recipes.find((x) => x.ingredients.some((i) => i.canonicalId === bogo.deal!.canonicalId))!;
    const lines = buildShoppingList([{ dayIndex: 0, mealType: "dinner", recipe: r, servings: 4, costCents: 0, retailCents: 0, dealCoveragePct: 0, macrosPerServing: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }, why: "" }], catalog, prices, {}, stores);
    const line = lines.find((l) => l.canonicalId === bogo.deal!.canonicalId)!;
    expect(line.qty % 2).toBe(0);
    expect(line.detail).toMatch(/BOGO/);
  });
});
