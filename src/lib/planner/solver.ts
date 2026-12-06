import type { MacroTargets } from "@/db/schema";
import { DEFAULT_MACROS, addMacros, macrosFromNutrition, roundMacros, scaleMacros, EMPTY_MACROS } from "@/lib/nutrition";
import { HEAVY_DISCOUNT } from "@/lib/normalize";
import { bestDealsByChain, buildPriceIndex, rankChains, storeSubsets } from "./pricing";
import { buildShoppingList, listTotals } from "./list";
import type { ListLine, PlanCatalog, PlanInput, PlanRecipe, PlanResult, PlanStore, PlannedSlot, PriceIndex } from "./types";

/* ----------------------------------- knobs ---------------------------------- */
const TRAVEL_CENTS_PER_MILE = 67; // IRS-style all-in vehicle cost, applied to a round trip
const EXTRA_STORE_CENTS = 350; // time cost of an additional stop
const MAX_REPEATS = 2; // a recipe may appear at most twice in a week
const MEAL_WEIGHTS: Record<string, number> = { breakfast: 0.25, lunch: 0.3, dinner: 0.4, snack: 0.05 };

export function mealTypesFor(mealsPerDay: number): string[] {
  if (mealsPerDay <= 1) return ["dinner"];
  if (mealsPerDay === 2) return ["lunch", "dinner"];
  if (mealsPerDay === 3) return ["breakfast", "lunch", "dinner"];
  return ["breakfast", "lunch", "dinner", "snack"];
}

/* -------------------------------- recipe filters ---------------------------- */
const DIET_REQUIRES: Record<string, string> = { vegetarian: "vegetarian", vegan: "vegan", pescatarian: "pescatarian", gluten_free: "gluten_free", dairy_free: "dairy_free", high_protein: "high_protein", low_carb: "low_carb", kid_friendly: "kid_friendly" };
const ALLERGEN_REQUIRES: Record<string, string> = { dairy: "dairy_free", egg: "egg_free", nuts: "nut_free", soy: "soy_free", fish: "fish_free", gluten: "gluten_free" };

export function recipeAllowed(r: PlanRecipe, c: PlanInput["constraints"], catalog: PlanCatalog, exclude: Set<string>): boolean {
  if (exclude.has(r.id)) return false;
  if (r.prepMinutes + r.cookMinutes > c.maxPrepMinutes) return false;
  for (const d of c.dietTags) {
    const need = DIET_REQUIRES[d];
    if (need && need !== "high_protein" && need !== "low_carb" && !r.dietTags.includes(need)) return false;
  }
  for (const a of c.allergens) {
    const need = ALLERGEN_REQUIRES[a];
    if (need && !r.dietTags.includes(need)) return false;
  }
  if (c.dislikes.length) {
    const words = c.dislikes.map((d) => d.toLowerCase().trim()).filter(Boolean);
    for (const ing of r.ingredients) {
      const item = catalog[ing.canonicalId];
      const hay = `${ing.canonicalId} ${item?.name ?? ""} ${(item?.tags ?? []).join(" ")}`.toLowerCase();
      if (words.some((w) => hay.includes(w) || ing.canonicalId.includes(w.replace(/\s+/g, "_")))) return false;
    }
    if (words.some((w) => r.name.toLowerCase().includes(w))) return false;
  }
  return true;
}

/* -------------------------------- recipe pricing ---------------------------- */
export type RecipeEval = { recipe: PlanRecipe; costCentsPerServing: number; retailCentsPerServing: number; dealShare: number; macrosPerServing: MacroTargets; sponsorBoost: number; why: string };

export function evaluateRecipe(r: PlanRecipe, catalog: PlanCatalog, prices: PriceIndex, pantry: PlanInput["pantry"]): RecipeEval | null {
  let cost = 0, retail = 0, dealCost = 0, boost = 0;
  let macros = EMPTY_MACROS;
  let best: { text: string; saving: number } | null = null;
  for (const ing of r.ingredients) {
    const item = catalog[ing.canonicalId];
    if (!item) { if (ing.optional) continue; return null; }
    const qty = ing.qty;
    const grams = qty * item.gramsPerBaseUnit;
    if (!ing.optional) macros = addMacros(macros, macrosFromNutrition(item.nutritionPer100g, grams));
    if (ing.optional) continue;
    const offer = prices[item.id];
    const baseline = (item.baselinePricePerUnitMicros / 1_000_000) * 100;
    const unit = offer ? (offer.pricePerUnitMicros / 1_000_000) * 100 : baseline;
    const inPantry = (pantry[item.id] ?? 0) >= qty;
    const lineCost = inPantry ? 0 : unit * qty;
    const lineRetail = inPantry ? 0 : baseline * qty;
    cost += lineCost;
    retail += lineRetail;
    if (offer?.isDeal && !inPantry) {
      dealCost += lineCost;
      const saving = lineRetail - lineCost;
      if (!best || saving > best.saving) best = { saving, text: `${item.name.split("(")[0].trim()} ${Math.round((offer.deal?.discountPct ?? 0) * 100)}% off at ${offer.store?.chainName ?? "a nearby store"}` };
    }
    if (offer?.sponsored) boost += offer.sponsored.boostWeight;
  }
  const per = 1 / r.servings;
  return {
    recipe: r,
    costCentsPerServing: cost * per,
    retailCentsPerServing: retail * per,
    dealShare: cost > 0 ? dealCost / cost : 0,
    macrosPerServing: scaleMacros(macros, per),
    sponsorBoost: Math.min(0.3, boost),
    why: best ? best.text : "Built from pantry staples and everyday low prices",
  };
}

/* ---------------------------------- scoring --------------------------------- */
type Ctx = { budgetPerServing: number; targetPerMeal: Record<string, MacroTargets>; macroTargets: MacroTargets };

function macroPenalty(m: MacroTargets, t: MacroTargets): number {
  const cal = Math.abs(m.calories - t.calories) / Math.max(1, t.calories);
  const prot = Math.max(0, (t.proteinG - m.proteinG) / Math.max(1, t.proteinG));
  return cal * 0.6 + prot * 0.8;
}

function slotScore(e: RecipeEval, mealType: string, ctx: Ctx, uses: number, rand: () => number): number {
  const costTerm = e.costCentsPerServing / Math.max(50, ctx.budgetPerServing); // 1.0 == exactly on budget
  const macro = macroPenalty(e.macrosPerServing, ctx.targetPerMeal[mealType] ?? ctx.macroTargets);
  const repeat = uses >= MAX_REPEATS ? 99 : uses * 0.45;
  return -costTerm * 1.0 + e.dealShare * 0.9 - macro * 0.7 + e.sponsorBoost - repeat + (rand() - 0.5) * 0.08;
}

function mulberry32(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ----------------------------------- solve ---------------------------------- */
export function solvePlan(input: PlanInput): PlanResult {
  const c = input.constraints;
  const meals = mealTypesFor(c.mealsPerDay);
  const exclude = new Set(input.excludeRecipeIds ?? []);
  const allowed = input.recipes.filter((r) => recipeAllowed(r, c, input.catalog, exclude));
  const pinned = new Map((input.pinned ?? []).map((p) => [`${p.dayIndex}:${p.mealType}`, p.recipeId]));
  const rand = mulberry32(input.seed ?? 42);
  const macroTargets = c.macroTargets ?? DEFAULT_MACROS;
  const weightSum = meals.reduce((s, m) => s + MEAL_WEIGHTS[m], 0);
  const targetPerMeal: Record<string, MacroTargets> = Object.fromEntries(meals.map((m) => [m, scaleMacros(macroTargets, MEAL_WEIGHTS[m] / weightSum)]));
  const servingsPerSlot = Math.max(1, c.householdSize);
  const totalServings = c.days * meals.length * servingsPerSlot;
  const ctx: Ctx = { budgetPerServing: c.budgetCents / totalServings, targetPerMeal, macroTargets };

  const byChain = bestDealsByChain(input.deals);
  const ranked = rankChains(input.stores, byChain).slice(0, 7);
  const subsetCandidates: PlanStore[][] = ranked.length ? [...storeSubsets(ranked.map((r) => r.store), Math.max(1, c.maxStores))] : [[]];
  if (!ranked.length && input.stores.length) subsetCandidates[0] = [input.stores[0]];

  let bestResult: PlanResult | null = null;
  for (const subset of subsetCandidates) {
    const prices = buildPriceIndex(input.catalog, subset, byChain, input.sponsorships);
    const evals = new Map<string, RecipeEval>();
    for (const r of allowed) { const e = evaluateRecipe(r, input.catalog, prices, input.pantry); if (e) evals.set(r.id, e); }
    const byMeal: Record<string, RecipeEval[]> = {};
    for (const m of meals) byMeal[m] = [...evals.values()].filter((e) => e.recipe.mealType === m);
    // Snack/breakfast libraries are small: let lunches double as snacks-free fallback so slots never go empty.
    for (const m of meals) if (byMeal[m].length < 3) byMeal[m] = [...byMeal[m], ...[...evals.values()].filter((e) => e.recipe.mealType !== m && (m === "snack" ? e.recipe.mealType === "breakfast" : e.recipe.mealType === "lunch" || e.recipe.mealType === "dinner"))];
    if (meals.some((m) => byMeal[m].length === 0)) continue;

    // Greedy construction
    const uses = new Map<string, number>();
    const slots: PlannedSlot[] = [];
    const candidatesBySlot: Record<string, string[]> = {};
    for (let day = 0; day < c.days; day++) {
      for (const m of meals) {
        const key = `${day}:${m}`;
        const pool = byMeal[m];
        const scored = pool.map((e) => ({ e, s: pinned.get(key) === e.recipe.id ? 1e6 : slotScore(e, m, ctx, uses.get(e.recipe.id) ?? 0, rand) })).sort((a, b) => b.s - a.s);
        const pick = scored[0].e;
        uses.set(pick.recipe.id, (uses.get(pick.recipe.id) ?? 0) + 1);
        candidatesBySlot[key] = scored.slice(0, 8).map((x) => x.e.recipe.id);
        slots.push(toSlot(day, m, pick, servingsPerSlot));
      }
    }
    // Local search on true (package-rounded) cost
    let current = assemble(slots, subset, prices, input, candidatesBySlot, ctx);
    for (let pass = 0; pass < 4; pass++) {
      let improved = false;
      for (let i = 0; i < slots.length; i++) {
        const key = `${slots[i].dayIndex}:${slots[i].mealType}`;
        if (pinned.has(key)) continue;
        for (const altId of candidatesBySlot[key].slice(0, 8)) {
          if (altId === slots[i].recipe.id) continue;
          const count = slots.filter((s) => s.recipe.id === altId).length;
          if (count >= MAX_REPEATS) continue;
          const alt = evals.get(altId)!;
          const trial = slots.slice();
          trial[i] = toSlot(slots[i].dayIndex, slots[i].mealType, alt, servingsPerSlot);
          const res = assemble(trial, subset, prices, input, candidatesBySlot, ctx);
          if (res.objective < current.objective - 1) { slots[i] = trial[i]; current = res; improved = true; }
        }
      }
      if (!improved) break;
    }
    if (!bestResult || current.objective < bestResult.objective) bestResult = current;
  }
  if (!bestResult) throw new Error("No recipes satisfy these constraints. Loosen the diet filters, allergens or prep-time limit.");
  return bestResult;
}

function toSlot(dayIndex: number, mealType: string, e: RecipeEval, servings: number): PlannedSlot {
  return { dayIndex, mealType, recipe: e.recipe, servings, costCents: Math.round(e.costCentsPerServing * servings), retailCents: Math.round(e.retailCentsPerServing * servings), dealCoveragePct: e.dealShare, macrosPerServing: e.macrosPerServing, why: e.why };
}

function assemble(slots: PlannedSlot[], stores: PlanStore[], prices: PriceIndex, input: PlanInput, candidatesBySlot: Record<string, string[]>, ctx: Ctx): PlanResult {
  const c = input.constraints;
  const list = buildShoppingList(slots, input.catalog, prices, input.pantry, stores);
  const { totalCents, retailCents, savingsCents, staplesCents } = listTotals(list);
  // Budget-relevant cost: perishables in full, staples only for the share this week consumes (min 25%).
  const weekCost = list.reduce((s, l) => s + (l.isStaple ? l.estPriceCents * Math.max(0.25, l.usedFraction) : l.estPriceCents), 0);
  const travelMiles = stores.reduce((s, st) => s + st.distanceMiles * 2, 0);
  const travelCents = Math.round(travelMiles * TRAVEL_CENTS_PER_MILE) + Math.max(0, stores.length - 1) * EXTRA_STORE_CENTS;
  const days = Math.max(1, c.days);
  const people = Math.max(1, c.householdSize);
  let macros = EMPTY_MACROS;
  for (const s of slots) macros = addMacros(macros, scaleMacros(s.macrosPerServing, s.servings));
  const perPersonDay = scaleMacros(macros, 1 / (days * people));
  const macroPen = macroPenalty(perPersonDay, ctx.macroTargets);
  const over = Math.max(0, weekCost - c.budgetCents);
  const dealLines = list.filter((l) => !l.fromPantry);
  const dealCoveragePct = dealLines.length ? dealLines.filter((l) => l.dealId).reduce((s, l) => s + l.estPriceCents, 0) / Math.max(1, totalCents) : 0;
  const objective = weekCost + travelCents + over * 2.5 + macroPen * 4000 - dealCoveragePct * 1500;
  return {
    slots, list, stores, totalCents, retailCents, savingsCents, staplesCents, weeklyCents: Math.round(weekCost), savingsPct: retailCents > 0 ? savingsCents / retailCents : 0, dealCoveragePct,
    macrosPerPersonPerDay: roundMacros(perPersonDay), travelMiles: Math.round(travelMiles * 10) / 10, budgetCents: c.budgetCents, overBudget: over > 0,
    explanation: "", tips: [], aiModel: null, candidatesBySlot, objective,
  };
}

/* ------------------------------ default narrative ---------------------------- */
export function describePlan(res: PlanResult, constraints: PlanInput["constraints"]): { explanation: string; tips: string[] } {
  const storeNames = res.stores.map((s) => s.chainName);
  const topDeals = res.list.filter((l) => l.dealId).sort((a, b) => (b.retailPriceCents - b.estPriceCents) - (a.retailPriceCents - a.estPriceCents)).slice(0, 3);
  const people = constraints.householdSize === 1 ? "1 person" : `${constraints.householdSize} people`;
  const parts: string[] = [];
  const weekly = res.totalCents - res.staplesCents;
  parts.push(`${constraints.days} days of ${mealTypesFor(constraints.mealsPerDay).length} meals a day for ${people} comes to ${(weekly / 100).toFixed(2)} dollars of groceries${res.staplesCents > 0 ? ` plus ${(res.staplesCents / 100).toFixed(2)} in pantry staples (oil, spices, grains) that will last for weeks` : ""}${res.overBudget ? `; counting the share of staples you use this week (${(res.weeklyCents / 100).toFixed(2)}) that runs over your ${(constraints.budgetCents / 100).toFixed(0)} dollar budget, so the plan leans on the cheapest proteins on sale` : `; ${(res.weeklyCents / 100).toFixed(2)} counts toward your ${(constraints.budgetCents / 100).toFixed(0)} dollar budget once staples are spread over the weeks they last`}.`);
  if (storeNames.length) parts.push(`Shop ${storeNames.length === 1 ? storeNames[0] : storeNames.slice(0, -1).join(", ") + " and " + storeNames.at(-1)} (${res.travelMiles} mi round trip total).`);
  if (topDeals.length) parts.push(`The menu leans on this week's steepest discounts: ${topDeals.map((d) => `${d.label} at ${d.storeName.split(" – ")[0]}`).join("; ")}.`);
  parts.push(`${Math.round(res.dealCoveragePct * 100)}% of the basket is on sale, saving ${(res.savingsCents / 100).toFixed(2)} dollars (${Math.round(res.savingsPct * 100)}%) versus typical shelf prices.`);
  const tips: string[] = [];
  const loyalty = res.list.filter((l) => /needs .*card|needs .*program|needs .*rewards|needs .*club|needs loyalty/i.test(l.detail));
  if (loyalty.length) tips.push(`${loyalty.length} item${loyalty.length > 1 ? "s" : ""} require a store loyalty card; sign up free at the service desk or in the store app before checkout.`);
  const coupons = res.list.filter((l) => /digital coupon/i.test(l.detail));
  if (coupons.length) tips.push(`Clip ${coupons.length} digital coupon${coupons.length > 1 ? "s" : ""} in the store app before you go.`);
  const bogo = res.list.filter((l) => /BOGO/.test(l.detail));
  if (bogo.length) tips.push(`BOGO items are counted in pairs on your list; freeze the extra ${bogo[0].label.toLowerCase()} for next week.`);
  const repeats = new Map<string, number>();
  for (const s of res.slots) repeats.set(s.recipe.name, (repeats.get(s.recipe.name) ?? 0) + 1);
  const twice = [...repeats.entries()].filter(([, n]) => n > 1).map(([n]) => n);
  if (twice.length) tips.push(`Cook ${twice[0]} once and portion it for both nights; it reheats well.`);
  if (res.macrosPerPersonPerDay.proteinG < (constraints.macroTargets?.proteinG ?? 0) * 0.9) tips.push("Protein lands a little under target; add a hard-boiled egg or Greek yogurt as a snack on heavy training days.");
  tips.push(`Prices are estimates from the circulars; items marked "regular price (est.)" were not on sale this week.`);
  return { explanation: parts.join(" "), tips: tips.slice(0, 5) };
}
export { listTotals, type ListLine };
export const heavyDiscount = HEAVY_DISCOUNT;
