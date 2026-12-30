import { and, eq, gte, inArray, ne } from "drizzle-orm";
import { env } from "@/lib/env";
import { getDb, schema } from "@/db";
import { recordImpressions } from "@/lib/services/sponsorships";
import type { PlanConstraints, PlanSummary } from "@/db/schema";
import { newId } from "@/lib/ids";
import { storesNear } from "@/lib/ingest/stores";
import { geocodeZip } from "@/lib/ingest/geocode";
import { ensureFreshDeals } from "@/lib/ingest/pipeline";
import { roundMacros } from "@/lib/nutrition";
import { solvePlan, describePlan, evaluateRecipe, idealPortion, mealCalorieGoals, planMacrosPerPersonDay, recipeAllowed, recipeSafeFor, safeDeals, hardCapOn } from "./solver";
import { buildPriceIndex, bestDealsByChain } from "./pricing";
import { buildShoppingList, lineOnSale, listTotals, reconcileShoppingList } from "./list";
import { enrichWithClaude, applyAiSwaps } from "./ai";
import { catalogForZip } from "@/lib/benchmarks";
import type { PantryStock, PlanCatalog, PlanDeal, PlanInput, PlanRecipe, PlanResult, PlanStore, PlanSponsorship } from "./types";

export * from "./types";
export { solvePlan, describePlan, mealTypesFor } from "./solver";
export { buildShoppingList, aggregateNeeds, listTotals, reconcileShoppingList, lineOnSale } from "./list";

/* ------------------------------ context loading ------------------------------ */
export async function loadCatalog(): Promise<PlanCatalog> {
  const db = await getDb();
  const rows = await db.select().from(schema.canonicalProducts);
  return Object.fromEntries(rows.map((r) => [r.id, { id: r.id, name: r.name, category: r.category, aisle: r.aisle, baseUnit: r.baseUnit, typicalPackageQty: r.typicalPackageQty, baselinePricePerUnitMicros: r.baselinePricePerUnitMicros, nutritionPer100g: r.nutritionPer100g, gramsPerBaseUnit: r.gramsPerBaseUnit, tags: r.tags, pantryStaple: r.pantryStaple }]));
}

export async function loadRecipes(): Promise<PlanRecipe[]> {
  const db = await getDb();
  const rows = await db.select().from(schema.recipes);
  const ings = await db.select().from(schema.recipeIngredients);
  const byRecipe = new Map<string, PlanRecipe["ingredients"]>();
  for (const i of ings) {
    let l = byRecipe.get(i.recipeId);
    if (!l) byRecipe.set(i.recipeId, (l = []));
    l.push({ canonicalId: i.canonicalId, qty: i.qty, optional: i.optional, note: i.note });
  }
  return rows.map((r) => ({ id: r.id, name: r.name, emoji: r.emoji, description: r.description, cuisine: r.cuisine, mealType: r.mealType, servings: r.servings, prepMinutes: r.prepMinutes, cookMinutes: r.cookMinutes, dietTags: r.dietTags, instructions: r.instructions, ingredients: byRecipe.get(r.id) ?? [] }));
}

export async function loadActiveDeals(zip: string, chainSlugs?: string[]): Promise<PlanDeal[]> {
  const db = await getDb();
  const now = Date.now();
  const where = [eq(schema.deals.zip, zip), gte(schema.deals.validTo, now - 86400000), eq(schema.deals.isFood, true)];
  if (chainSlugs?.length) where.push(inArray(schema.deals.chainSlug, chainSlugs));
  // Sample ads never reach a live plan, even if old rows are still in the database.
  if (!env.demoDealsAllowed) where.push(ne(schema.deals.source, "demo"));
  const rows = await db.select().from(schema.deals).where(and(...where));
  // Walmart prices get no grace day: its affiliate terms allow prices at most 24 hours old, and validTo marks exactly that.
  return rows.filter((d) => d.canonicalId && d.pricePerUnitMicros != null && d.status !== "dead" && (d.source !== "walmart" || d.validTo >= now)).map((d) => ({
    id: d.id, source: d.source, chainSlug: d.chainSlug, chainName: d.chainName, canonicalId: d.canonicalId!, rawName: d.rawName, dealType: d.dealType, priceCents: d.priceCents,
    packageQty: d.packageQty, packageUnit: d.packageUnit, pricePerUnitMicros: d.pricePerUnitMicros!, discountPct: d.discountPct ?? 0, qtyRequired: d.qtyRequired,
    conditions: d.conditions, matchConfidence: d.matchConfidence, imageUrl: d.imageUrl, status: d.status, originalPriceCents: d.originalPriceCents, historyRegularCents: d.historyRegularCents, everyday: d.everyday,
  }));
}

export async function loadPantry(householdId: string, catalog: PlanCatalog): Promise<PantryStock> {
  const db = await getDb();
  const rows = await db.select().from(schema.pantryItems).where(eq(schema.pantryItems.householdId, householdId));
  const stock: PantryStock = {};
  for (const r of rows) {
    if (!r.canonicalId || !catalog[r.canonicalId]) continue;
    // Unknown quantity means "I have some": cover a typical package worth.
    const qty = r.qty && r.qty > 0 ? r.qty : catalog[r.canonicalId].typicalPackageQty;
    stock[r.canonicalId] = (stock[r.canonicalId] ?? 0) + qty;
  }
  return stock;
}

export async function loadSponsorships(): Promise<PlanSponsorship[]> {
  const db = await getDb();
  const now = Date.now();
  const rows = await db.select().from(schema.sponsorships).where(eq(schema.sponsorships.active, true));
  return rows.filter((s) => s.startsAt <= now && s.endsAt >= now).map((s) => ({ id: s.id, brand: s.brand, sponsorName: s.sponsorName, canonicalId: s.canonicalId, boostWeight: s.boostWeight }));
}

export async function loadStoresForZip(zip: string, radiusMiles: number, excludedStoreIds: string[] = []): Promise<PlanStore[]> {
  const center = await geocodeZip(zip);
  const near = await storesNear(center, radiusMiles);
  return near.filter((s) => !excludedStoreIds.includes(s.id)).map((s) => ({ id: s.id, chainSlug: s.chainSlug, chainName: s.chainName, name: s.name, distanceMiles: Math.round(s.distanceMiles * 10) / 10, loyaltyProgram: s.loyaltyProgram, locationPrecision: s.locationPrecision, source: s.source }));
}

/* --------------------------------- generate --------------------------------- */
export type GenerateOptions = {
  householdId: string;
  userId: string;
  constraints: PlanConstraints;
  excludedStoreIds?: string[];
  excludeRecipeIds?: string[];
  pinned?: { dayIndex: number; mealType: string; recipeId: string }[];
  /** Recipes from the previous plan; the planner prefers different ones this week. */
  recentRecipeIds?: string[];
  useAi?: boolean;
  seed?: number;
};

export async function generateMealPlan(opts: GenerateOptions): Promise<{ planId: string; listId: string; result: PlanResult }> {
  const c = opts.constraints;
  await ensureFreshDeals(c.zip, c.radiusMiles);
  const [baseCatalog, recipes, sponsorships, stores] = await Promise.all([loadCatalog(), loadRecipes(), loadSponsorships(), loadStoresForZip(c.zip, c.radiusMiles, opts.excludedStoreIds)]);
  // Optional (BENCHMARK_TYPICAL_PRICES): non-sale ingredients priced at the BLS regional average. Unchanged when off.
  const catalog = await catalogForZip(baseCatalog, c.zip);
  let deals = await loadActiveDeals(c.zip, stores.map((s) => s.chainSlug));
  // Demo circulars only back-fill ZIPs with no live data; never mix them with real stores.
  const liveChains = new Set(deals.filter((d) => d.source !== "demo").map((d) => d.chainSlug));
  const liveStores = liveChains.size ? stores.filter((s) => liveChains.has(s.chainSlug) || s.source !== "demo") : stores;
  if (liveChains.size) deals = deals.filter((d) => d.source !== "demo");
  const planStores = liveChains.size ? liveStores.filter((s) => s.source !== "demo") : stores;
  // Ad items that name one of the household's allergens are never priced into the plan or the list.
  deals = safeDeals(deals, c.allergens);
  const pantry = await loadPantry(opts.householdId, catalog);
  const input: PlanInput = { constraints: c, catalog, recipes, deals, stores: planStores, pantry, sponsorships, excludeRecipeIds: opts.excludeRecipeIds, pinned: opts.pinned, recentRecipeIds: opts.recentRecipeIds, seed: opts.seed ?? Date.now() % 100000 };

  let result = solvePlan(input);
  let aiModel: string | null = null;
  let narrative = describePlan(result, c);
  if (opts.useAi !== false) {
    const ai = await enrichWithClaude(input, result);
    if (ai) {
      const recipesById = new Map(recipes.map((r) => [r.id, r]));
      const { slots, applied } = applyAiSwaps(result, ai.output, recipesById, (r, dayIndex) => recipeAllowed(r, c, catalog, new Set(opts.excludeRecipeIds ?? []), dayIndex));
      if (applied > 0) {
        // Re-cost the swapped plan with the same stores; only keep it if still within budget + 3 %.
        const byChain = bestDealsByChain(deals, sponsorships);
        const prices = buildPriceIndex(catalog, result.stores, byChain, sponsorships);
        const goals = mealCalorieGoals(c.mealsPerDay, c.macroTargets);
        const people = Math.max(1, c.householdSize);
        const recosted = slots.map((s, i) => {
          const e = evaluateRecipe(s.recipe, catalog, prices, pantry);
          if (!e) return s;
          // Keep the solver's portion for unchanged meals; size a swapped-in recipe to the meal's calorie goal.
          const servings = s.recipe.id === result.slots[i]?.recipe.id ? s.servings : people * idealPortion(e.macrosPerServing.calories, goals[s.mealType] ?? 0);
          return { ...s, servings, costCents: Math.round(e.costCentsPerServing * servings), retailCents: Math.round(e.retailCentsPerServing * servings), dealCoveragePct: e.dealShare, macrosPerServing: e.macrosPerServing };
        });
        const list = buildShoppingList(recosted, catalog, prices, pantry, result.stores);
        const t = listTotals(list);
        // A hard cap is measured at the register: a swap may not push the amount due over the cap (or above what the plan already cost).
        const swapFits = hardCapOn(c) ? t.totalCents <= Math.max(c.budgetCents, result.totalCents) : t.totalCents - t.staplesCents <= Math.max(c.budgetCents * 1.03, result.totalCents - result.staplesCents);
        if (swapFits) {
          const weeklyCents = Math.round(list.reduce((s, l) => s + (l.isStaple ? l.estPriceCents * Math.max(0.25, l.usedFraction) : l.estPriceCents), 0));
          result = { ...result, slots: recosted, list, ...t, weeklyCents, savingsPct: t.retailCents ? t.savingsCents / t.retailCents : 0, overBudget: hardCapOn(c) ? t.totalCents > c.budgetCents : weeklyCents > c.budgetCents, capMet: !hardCapOn(c) || t.totalCents <= c.budgetCents, macrosPerPersonPerDay: roundMacros(planMacrosPerPersonDay(recosted, c)), dealCoveragePct: list.filter(lineOnSale).reduce((s, l) => s + l.estPriceCents, 0) / Math.max(1, t.totalCents) };
        } else {
          // swaps rejected: keep notes only
          result = { ...result, slots: result.slots.map((s) => ({ ...s, why: slots.find((x) => x.dayIndex === s.dayIndex && x.mealType === s.mealType && x.recipe.id === s.recipe.id)?.why ?? s.why })) };
        }
      } else {
        result = { ...result, slots };
      }
      narrative = { explanation: ai.output.explanation, tips: ai.output.tips };
      aiModel = ai.model;
    }
  }
  result = { ...result, explanation: narrative.explanation, tips: narrative.tips, aiModel };
  // Hard cap: say plainly whether the amount due at the register came in under it. Never show a clean result when it did not.
  if (hardCapOn(c)) {
    const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
    const capTip = result.capMet
      ? `Hard cap met: ${money(result.totalCents)} due at checkout against your ${money(c.budgetCents)} cap.`
      : `Hard cap not met: the cheapest plan we could build comes to ${money(result.totalCents)} at checkout, ${money(result.totalCents - c.budgetCents)} over your ${money(c.budgetCents)} cap${result.staplesCents > 0 ? `, and ${money(result.staplesCents)} of that is one-time staples (oil, spices, rice) you keep for later weeks` : ""}. Raise the cap, stock a few staples first, or turn the hard cap off to see the best-value plan.`;
    result = { ...result, tips: [capTip, ...result.tips] };
  }
  // The list must cover the menu with the food the recipes name. Say so plainly if it does not, rather than show a clean total.
  const unreconciled = reconcileShoppingList(result.slots, result.list, catalog, pantry, new Map(deals.map((d) => [d.id, d.rawName])));
  if (unreconciled.length) {
    console.error("[plan] list does not reconcile with the menu:", JSON.stringify(unreconciled));
    result = { ...result, tips: [...result.tips, `We could not fully price ${[...new Set(unreconciled.map((p) => p.label))].slice(0, 4).join(", ")}. Check those items before you shop; the total may be low.`] };
  }
  // Last line of defence: a plan that breaks an allergy is never saved, whatever path built it.
  const unsafe = result.slots.filter((s) => !recipeSafeFor(s.recipe, c.allergens, catalog));
  if (unsafe.length) throw new Error(`Refusing to save a plan with allergen conflicts: ${unsafe.map((s) => s.recipe.id).join(", ")}`);
  const ids = await persistPlan(opts, result);
  return { ...ids, result };
}

async function persistPlan(opts: GenerateOptions, result: PlanResult): Promise<{ planId: string; listId: string }> {
  const db = await getDb();
  const planId = newId();
  const listId = newId();
  const now = Date.now();
  const summary: PlanSummary = {
    totalCents: result.totalCents, retailCents: result.retailCents, savingsCents: result.savingsCents, savingsPct: result.savingsPct, dealCoveragePct: result.dealCoveragePct, staplesCents: result.staplesCents, weeklyCents: result.weeklyCents,
    macrosPerPersonPerDay: result.macrosPerPersonPerDay, storeIds: result.stores.map((s) => s.id), storeNames: result.stores.map((s) => s.name), travelMiles: result.travelMiles, unlocatedStoreNames: result.unlocatedStoreNames, hardCap: result.hardCap, capMet: result.capMet,
    explanation: result.explanation, tips: result.tips, aiModel: result.aiModel,
  };
  await db.transaction(async (tx) => {
    await tx.update(schema.mealPlans).set({ status: "archived" }).where(and(eq(schema.mealPlans.householdId, opts.householdId), eq(schema.mealPlans.status, "active")));
    await tx.update(schema.shoppingLists).set({ status: "archived", updatedAt: now }).where(and(eq(schema.shoppingLists.householdId, opts.householdId), eq(schema.shoppingLists.status, "active")));
    await tx.insert(schema.mealPlans).values({ id: planId, householdId: opts.householdId, createdBy: opts.userId, weekStart: startOfWeek(now), status: "active", constraints: opts.constraints, summary, listId });
    for (const s of result.slots) {
      await tx.insert(schema.mealPlanSlots).values({ id: newId(), planId, dayIndex: s.dayIndex, mealType: s.mealType, recipeId: s.recipe.id, servings: s.servings, costCents: s.costCents, retailCents: s.retailCents, dealCoveragePct: s.dealCoveragePct, macros: s.macrosPerServing, why: s.why });
    }
    await tx.insert(schema.shoppingLists).values({ id: listId, householdId: opts.householdId, planId, name: `Week of ${new Date(now).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, status: "active", version: 1, createdBy: opts.userId, updatedAt: now });
    for (const l of result.list) {
      await tx.insert(schema.shoppingListItems).values({ id: newId(), listId, canonicalId: l.canonicalId, dealId: l.dealId, storeId: l.storeId, storeName: l.storeName, label: l.label, detail: l.detail, qty: l.qty, unitLabel: l.unitLabel, estPriceCents: l.estPriceCents, retailPriceCents: l.retailPriceCents, retailBasis: l.retailBasis, category: l.category, aisle: l.aisle, checked: l.fromPantry, checkedBy: null, addedBy: opts.userId, sortOrder: l.sortOrder, updatedAt: now });
    }
  });
  await recordImpressions(result.list.map((l) => l.sponsorshipId).filter((x): x is string => Boolean(x)));
  return { planId, listId };
}

function startOfWeek(t: number) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d.getTime();
}
