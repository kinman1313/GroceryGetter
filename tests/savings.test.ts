import { describe, expect, it } from "vitest";
import { normalizeDeal, storeRegularCents } from "@/lib/normalize";
import { regularUnitPrice, buildPriceIndex } from "@/lib/planner/pricing";
import { buildShoppingList, listTotals } from "@/lib/planner/list";
import type { PlanDeal, PlanStore, PlannedSlot } from "@/lib/planner/types";
import { receiptLines, savingsEstimated } from "@/lib/receipt";
import { staticCatalog, staticRecipes } from "./helpers";

const catalog = staticCatalog();

describe("store regular prices", () => {
  it("believes a printed regular price only when it is above the sale price and within 10x", () => {
    expect(storeRegularCents(299, 399)).toBe(399);
    expect(storeRegularCents(299, 299)).toBeNull();
    expect(storeRegularCents(299, 199)).toBeNull();
    expect(storeRegularCents(100, 1001)).toBeNull();
    expect(storeRegularCents(null, 399)).toBeNull();
    expect(storeRegularCents(299, null)).toBeNull();
  });

  it("measures a deal's discount against the store's own regular price when the ad prints one", () => {
    const withReg = normalizeDeal({ name: "Large Grade A Eggs 18 ct", currentPrice: 3.0, originalPrice: 4.0 });
    expect(withReg.canonicalId).toBe("eggs");
    expect(withReg.discountPct).toBeCloseTo(0.25, 4);
    // Same item, no regular price printed: falls back to the typical U.S. price ($0.29/egg → $5.22 for 18).
    const noReg = normalizeDeal({ name: "Large Grade A Eggs 18 ct", currentPrice: 3.0 });
    expect(noReg.discountPct).toBeCloseTo(1 - 3.0 / (0.29 * 18), 3);
  });

  it("applies a printed % off to the store's regular price", () => {
    const d = normalizeDeal({ name: "Large Grade A Eggs 18 ct", currentPrice: null, prePriceText: "25% off", originalPrice: 4.0 });
    expect(d.dealType).toBe("percent_off");
    expect(d.priceCents).toBe(300);
    expect(d.discountPct).toBeCloseTo(0.25, 4);
  });

  it("still flags a wrong match against the typical price even when the store's ratio looks normal", () => {
    // A $40 item matched to eggs: the store says 20% off, but it is nothing like a carton of eggs.
    const d = normalizeDeal({ name: "Large Grade A Eggs 18 ct", currentPrice: 40.0, originalPrice: 50.0 });
    const fine = normalizeDeal({ name: "Large Grade A Eggs 18 ct", currentPrice: 4.0, originalPrice: 5.0 });
    expect(d.matchConfidence).toBeLessThan(fine.matchConfidence);
  });
});

const deal = (over: Partial<PlanDeal>): PlanDeal => ({
  id: "d1", source: "flipp", chainSlug: "fiesta", chainName: "Fiesta Mart", canonicalId: "eggs", rawName: "Large Eggs 18 ct", dealType: "regular",
  priceCents: 300, packageQty: 18, packageUnit: "ct", pricePerUnitMicros: Math.round((3 / 18) * 1_000_000), discountPct: 0.25, qtyRequired: 1,
  conditions: { loyaltyRequired: false, digitalCouponRequired: false, limit: null, minQty: null, memberOnly: false, notes: [] }, matchConfidence: 0.9, imageUrl: null, status: "active", originalPriceCents: 400, ...over,
});

describe("regularUnitPrice", () => {
  const eggs = catalog.eggs;
  it("uses the store's regular price, scaled to the unit", () => {
    const r = regularUnitPrice(eggs, deal({}));
    expect(r.basis).toBe("store");
    expect(Math.abs(r.micros - (4 / 18) * 1_000_000)).toBeLessThanOrEqual(2); // micro-dollar rounding
  });
  it("falls back to the typical price with no deal, no printed regular price, or sample ads", () => {
    for (const d of [null, deal({ originalPriceCents: null }), deal({ source: "demo" })]) {
      const r = regularUnitPrice(eggs, d);
      expect(r.basis).toBe("typical");
      expect(r.micros).toBe(eggs.baselinePricePerUnitMicros);
    }
  });
});

describe("shopping list savings", () => {
  const store: PlanStore = { id: "s1", chainSlug: "fiesta", chainName: "Fiesta Mart", name: "Fiesta Mart", distanceMiles: 1, loyaltyProgram: null, locationPrecision: "exact", source: "osm" };
  const recipe = staticRecipes().find((r) => r.ingredients.some((i) => i.canonicalId === "eggs" && !i.optional))!;
  const slot: PlannedSlot = { dayIndex: 0, mealType: "breakfast", recipe, servings: recipe.servings, costCents: 0, retailCents: 0, dealCoveragePct: 0, macrosPerServing: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }, why: "" };
  const lineFor = (d: PlanDeal) => {
    const prices = buildPriceIndex(catalog, [store], new Map([["fiesta", new Map([["eggs", d]])]]), []);
    return buildShoppingList([slot], catalog, prices, {}, [store]).find((l) => l.canonicalId === "eggs")!;
  };

  it("counts savings against the store's regular price and says so", () => {
    const l = lineFor(deal({}));
    expect(l.retailBasis).toBe("store");
    expect(l.retailPriceCents).toBe(400 * l.qty);
    expect(l.retailPriceCents - l.estPriceCents).toBe(100 * l.qty);
    expect(l.detail).toContain("reg. $4.00");
  });

  it("labels the saving an estimate when the ad gave no regular price", () => {
    const l = lineFor(deal({ originalPriceCents: null, discountPct: 1 - 3 / (0.29 * 18) }));
    expect(l.retailBasis).toBe("typical");
    expect(l.retailPriceCents).toBe(Math.round(0.29 * 100 * 18) * l.qty);
    expect(l.detail).toMatch(/vs ~\$5\.22 typical/);
  });

  it("can report a smaller saving than the typical price would have, which is the honest number", () => {
    // The store's own regular price ($4.00) is below the typical price ($5.22): we claim $1.00, not $2.22.
    const store = lineFor(deal({}));
    const typical = lineFor(deal({ originalPriceCents: null }));
    expect(listTotals([store]).savingsCents).toBeLessThan(listTotals([typical]).savingsCents);
  });
});

describe("receipt marks estimated savings", () => {
  const item = (basis: "store" | "typical" | null, est = 300, retail = 400) => ({ label: "Eggs", qty: 1, unitLabel: null, storeName: "Fiesta Mart", estPriceCents: est, retailPriceCents: retail, checked: true, retailBasis: basis });
  it("is exact only when every saving came from the store's own prices", () => {
    expect(savingsEstimated(receiptLines([item("store"), item("store")]))).toBe(false);
    expect(savingsEstimated(receiptLines([item("store"), item("typical")]))).toBe(true);
    // Older lists have no basis recorded: treated as estimates.
    expect(savingsEstimated(receiptLines([item(null)]))).toBe(true);
    // An estimated regular price on a line with no saving doesn't make the total approximate.
    expect(savingsEstimated(receiptLines([item("store"), item("typical", 300, 300)]))).toBe(false);
  });
});
