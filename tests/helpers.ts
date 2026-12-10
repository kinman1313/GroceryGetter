import { CATALOG, CATALOG_BY_ID } from "@/data/catalog";
import { RECIPES, deriveRecipeTags } from "@/data/recipes";
import { recipeMacros, scaleMacros } from "@/lib/nutrition";
import { micros } from "@/lib/money";
import { normalizeDeal } from "@/lib/normalize";
import { buildDemoCirculars } from "@/lib/ingest/demo";
import { resolveChain } from "@/lib/ingest/chains";
import type { PlanCatalog, PlanDeal, PlanRecipe, PlanStore } from "@/lib/planner/types";

/** Static (DB-free) versions of the planner loaders, built from the same source data the seed uses. */
export function staticCatalog(): PlanCatalog {
  return Object.fromEntries(CATALOG.map((c) => [c.id, { id: c.id, name: c.name, category: c.category, aisle: c.aisle, baseUnit: c.baseUnit, typicalPackageQty: c.typicalPackageQty, baselinePricePerUnitMicros: micros(c.baselinePricePerUnit), nutritionPer100g: c.nutritionPer100g, gramsPerBaseUnit: c.gramsPerBaseUnit, tags: c.tags, pantryStaple: c.pantryStaple }]));
}

export function staticRecipes(): PlanRecipe[] {
  return RECIPES.map((r) => {
    const perServing = scaleMacros(recipeMacros(r.ingredients, CATALOG_BY_ID), 1 / r.servings);
    return { id: r.id, name: r.name, emoji: r.emoji, description: r.description, cuisine: r.cuisine, mealType: r.mealType, servings: r.servings, prepMinutes: r.prepMinutes, cookMinutes: r.cookMinutes, dietTags: deriveRecipeTags(r, CATALOG_BY_ID, perServing), instructions: r.instructions, ingredients: r.ingredients.map((i) => ({ canonicalId: i.id, qty: i.qty, optional: Boolean(i.optional), note: i.note ?? null })) };
  });
}

/** Demo circulars for a ZIP → normalized PlanDeals + one store per chain. */
/** Demo circulars rotate weekly, so tests pin the week: otherwise a planner assertion can pass one Tuesday and fail the next. */
export const DEMO_WEEK = new Date("2026-12-03T12:00:00Z");

export function demoMarket(zip = "60614", now: Date = DEMO_WEEK) {
  const circulars = buildDemoCirculars(zip, now);
  const deals: PlanDeal[] = [];
  const stores: PlanStore[] = [];
  circulars.forEach((c, ci) => {
    const chain = resolveChain(c.chainLabel);
    stores.push({ id: `store-${chain.slug}`, chainSlug: chain.slug, chainName: chain.name, name: chain.name, distanceMiles: 0.8 + ci * 0.9, loyaltyProgram: chain.loyaltyProgram ?? null, locationPrecision: "exact", source: "demo" });
    for (const item of c.items) {
      const d = normalizeDeal(item);
      if (!d.canonicalId || d.pricePerUnitMicros == null || d.skip) continue;
      deals.push({ id: `${c.externalId}:${item.externalId}`, source: "demo", chainSlug: chain.slug, chainName: chain.name, canonicalId: d.canonicalId, rawName: item.name, dealType: d.dealType, priceCents: d.priceCents, packageQty: d.packageQty, packageUnit: d.packageUnit, pricePerUnitMicros: d.pricePerUnitMicros, discountPct: d.discountPct ?? 0, qtyRequired: d.qtyRequired, conditions: d.conditions, matchConfidence: d.matchConfidence, imageUrl: null, status: "active", originalPriceCents: d.originalPriceCents });
    }
  });
  return { deals, stores, circulars };
}
