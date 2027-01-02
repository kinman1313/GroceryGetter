import type { MacroTargets } from "@/db/schema";
import { ALLERGEN_FREE_TAG, dealUnsafeFor, isAllergenId, recipeAllergens } from "@/data/allergens";
import { DEFAULT_MACROS, addMacros, macrosFromNutrition, roundMacros, scaleMacros, EMPTY_MACROS } from "@/lib/nutrition";
import { HEAVY_DISCOUNT } from "@/lib/normalize";
import { bestDealsByChain, buildPriceIndex, rankChains, regularUnitPrice, storeSubsets } from "./pricing";
import { buildShoppingList, listTotals } from "./list";
import { cookingPrefPlanCents, cookingPrefSlotBonus, cuisineStreakApplies, matchesCookingStyle, skillLabel, styleLabel } from "./cooking-prefs";
import type { ListLine, PlanCatalog, PlanInput, PlanRecipe, PlanResult, PlanStore, PlannedSlot, PriceIndex } from "./types";

/* ----------------------------------- knobs ---------------------------------- */
const TRAVEL_CENTS_PER_MILE = 67; // IRS-style all-in vehicle cost, applied to a round trip
const EXTRA_STORE_CENTS = 350; // time cost of an additional stop
const CANDIDATES_PER_SLOT = 12; // alternatives kept per slot for local search, swaps and the AI pass
// Variety costs, in cents, folded into the plan objective so cost savings can't quietly undo them.
const VARIETY_REPEAT_CENTS = 900; // each extra serving-day of a lunch/dinner recipe already on the plan
const VARIETY_SIDE_REPEAT_CENTS = 150; // the same for breakfasts and snacks, where a repeat is normal
const VARIETY_PROTEIN_STREAK_CENTS = 180; // same main protein as the previous day's same meal, or as the other main meal that day
const VARIETY_PROTEIN_OVERUSE_CENTS = 120; // each main meal past 3 built on the same protein
const VARIETY_CUISINE_STREAK_CENTS = 90; // three dinners in a row from the same cuisine
const VARIETY_RECENT_CENTS = 1200; // recipe was on last week's plan
const CUISINE_SPREAD_CENTS = 60; // reward per distinct cuisine across the week's lunches and dinners
const LOCAL_SEARCH_MIN_GAIN_CENTS = 75; // a swap must save this much to replace a pick: keeps creative picks that cost pennies more
const CREATIVITY_JITTER = 0.35; // random spread in slot scoring, so regenerating gives a genuinely different week
/** Weekend dinners (Saturday, Sunday) may take this long, so roasts, braises and ribs fit there. */
export const WEEKEND_DINNER_MAX_MINUTES = 180;
const WEEKEND_SPECIAL_BONUS = 0.4; // greedy nudge toward a "special" (steak, roast) on a weekend dinner
const WEEKEND_SPECIAL_CREDIT_CENTS = 450; // once a week: what one weekend special is worth against the grocery bill
/** Hard cap: per cent the register total exceeds the cap. Large enough that no calorie or variety gain outweighs getting under it. */
const HARD_CAP_WEIGHT = 40;
/** Under a hard cap, portions may shrink to this fraction of a plate, but only after cheaper recipes have been tried. */
export const MIN_HARD_CAP_PORTION = 0.75;
const CASH_OVER_WEIGHT = 0.6; // per cent the register total exceeds the cap (this week's own cost over budget weighs 2.5)
const WEEKEND_SPECIAL_BUDGET_SHARE = 0.15; // and, while the week fits the budget, its cost up to this share of the budget counts as free
/** What one weekend special is worth in the objective: a fixed credit plus its own cost, capped by the budget share. */
export const weekendSpecialCreditCents = (specialCostCents: number, budgetCents: number) => WEEKEND_SPECIAL_CREDIT_CENTS + Math.min(specialCostCents, budgetCents * WEEKEND_SPECIAL_BUDGET_SHARE);

/* ---------------------------------- portions -------------------------------- */
/** Plans aim a little under the calorie target: close enough to matter, without forcing heavy food. */
export const CALORIE_GOAL_SHARE = 0.95;
/** Calories within this band of the target cost nothing in scoring (under / over, as fractions). */
export const CALORIE_BAND = { under: 0.12, over: 0.05 };
export const PORTION_STEP = 0.25;
export const MAX_PORTION = 1.5;

/**
 * Portion multiplier (1, 1.25, 1.5) that brings one serving of a recipe up toward a meal's calorie goal.
 * Rounds down, so a plate lands at or a little under the goal; never shrinks a recipe below one serving.
 */
export function idealPortion(kcalPerServing: number, mealGoalKcal: number): number {
  if (!(kcalPerServing > 0) || !(mealGoalKcal > 0)) return 1;
  const p = Math.round(mealGoalKcal / kcalPerServing / PORTION_STEP - 0.1) * PORTION_STEP;
  return Math.min(MAX_PORTION, Math.max(1, p));
}

/** "1¼×"-style label for a portion multiplier. */
export function portionLabel(portion: number): string {
  const whole = Math.floor(portion + 1e-9);
  const frac = Math.round((portion - whole) * 4);
  if (whole === 0 && frac > 0) return `${["", "¼", "½", "¾"][frac]}×`;
  return `${whole}${["", "¼", "½", "¾"][frac] ?? ""}×`;
}

/** Calorie goal per serving for each meal type: the daily target split by meal weight, aimed slightly under. */
export function mealCalorieGoals(mealsPerDay: number, targets: MacroTargets | null | undefined): Record<string, number> {
  const meals = mealTypesFor(mealsPerDay);
  const t = targets ?? DEFAULT_MACROS;
  const weightSum = meals.reduce((s, m) => s + MEAL_WEIGHTS[m], 0);
  return Object.fromEntries(meals.map((m) => [m, (t.calories * CALORIE_GOAL_SHARE * MEAL_WEIGHTS[m]) / weightSum]));
}

/**
 * Average macros each person eats per day on a plan. Leftovers night still feeds everyone, so it counts
 * as an average dinner from the plan. Shared by the solver, swaps and the AI review so all agree.
 */
export function planMacrosPerPersonDay(slots: PlannedSlot[], c: { days: number; householdSize: number; mealsPerDay: number; leftoverNight?: boolean }): MacroTargets {
  let macros = EMPTY_MACROS;
  for (const s of slots) macros = addMacros(macros, scaleMacros(s.macrosPerServing, s.servings));
  const dinners = slots.filter((s) => s.mealType === "dinner");
  if (leftoverNightDay(c) >= 0 && dinners.length) {
    let avg = EMPTY_MACROS;
    for (const s of dinners) avg = addMacros(avg, scaleMacros(s.macrosPerServing, s.servings));
    macros = addMacros(macros, scaleMacros(avg, 1 / dinners.length));
  }
  return scaleMacros(macros, 1 / (Math.max(1, c.days) * Math.max(1, c.householdSize)));
}
const MEAL_WEIGHTS: Record<string, number> = { breakfast: 0.25, lunch: 0.3, dinner: 0.4, snack: 0.05 };

export function mealTypesFor(mealsPerDay: number): string[] {
  if (mealsPerDay <= 1) return ["dinner"];
  if (mealsPerDay === 2) return ["lunch", "dinner"];
  if (mealsPerDay === 3) return ["breakfast", "lunch", "dinner"];
  return ["breakfast", "lunch", "dinner", "snack"];
}

/* ---------------------------------- variety --------------------------------- */
const PROTEIN_FAMILY_TAGS = ["seafood", "poultry", "beef", "pork", "lamb"] as const;

/** The recipe's main protein family (poultry, beef, pork, seafood, egg, plant, none) from its heaviest protein ingredient. */
export function proteinFamily(r: PlanRecipe, catalog: PlanCatalog): string {
  let best: { family: string; grams: number } | null = null;
  for (const ing of r.ingredients) {
    const item = catalog[ing.canonicalId];
    if (!item || ing.optional || !item.tags.includes("protein")) continue;
    const family = PROTEIN_FAMILY_TAGS.find((t) => item.tags.includes(t)) ?? (item.tags.includes("egg") ? "egg" : item.tags.includes("dairy") ? "dairy" : item.tags.includes("vegan") || item.tags.includes("vegetarian") ? "plant" : "other");
    const grams = ing.qty * item.gramsPerBaseUnit;
    if (!best || grams > best.grams) best = { family, grams };
  }
  return best?.family ?? "none";
}

const MAIN_MEALS = new Set(["lunch", "dinner"]);

/**
 * The day whose dinner is "leftovers night" (the household eats up what is in the fridge), or -1.
 * It is the last night of the plan, the night before the next shop, when the fridge is fullest.
 */
export function leftoverNightDay(c: { leftoverNight?: boolean; days: number; mealsPerDay: number }): number {
  if (!c.leftoverNight || c.days < 2 || !mealTypesFor(c.mealsPerDay).includes("dinner")) return -1;
  return c.days - 1;
}

/**
 * How many times one recipe may appear in a week. Lunches and dinners: once whenever the filtered
 * library has at least as many recipes as there are days, otherwise just enough repeats to fill the
 * week. Breakfasts and snacks may appear twice (a go-to breakfast is normal and keeps costs down).
 */
export function repeatLimit(poolSize: number, slotsOfType: number, mealType = "dinner"): number {
  if (poolSize <= 0) return slotsOfType;
  const needed = Math.max(1, Math.ceil(slotsOfType / poolSize));
  return MAIN_MEALS.has(mealType) ? needed : Math.max(2, needed);
}

/** Variety cost of a whole plan in cents (0 for a fully varied week). */
export function varietyPenaltyCents(slots: PlannedSlot[], catalog: PlanCatalog, recent: Set<string>, skipCuisineStreak = false): number {
  let cents = 0;
  const counts = new Map<string, { n: number; main: boolean }>();
  for (const s of slots) {
    const cur = counts.get(s.recipe.id) ?? { n: 0, main: false };
    counts.set(s.recipe.id, { n: cur.n + 1, main: cur.main || MAIN_MEALS.has(s.mealType) });
  }
  for (const { n, main } of counts.values()) if (n > 1) cents += (n - 1) * (main ? VARIETY_REPEAT_CENTS : VARIETY_SIDE_REPEAT_CENTS);
  // Rotation applies to lunches and dinners; a go-to breakfast or snack returning next week is fine.
  for (const s of slots) if (MAIN_MEALS.has(s.mealType) && recent.has(s.recipe.id)) cents += VARIETY_RECENT_CENTS;
  const fam = new Map<string, string>();
  const familyCount = new Map<string, number>();
  for (const s of slots) {
    if (!MAIN_MEALS.has(s.mealType)) continue;
    const f = proteinFamily(s.recipe, catalog);
    fam.set(`${s.dayIndex}:${s.mealType}`, f);
    if (f !== "none" && f !== "other") familyCount.set(f, (familyCount.get(f) ?? 0) + 1);
  }
  for (const n of familyCount.values()) if (n > 3) cents += (n - 3) * VARIETY_PROTEIN_OVERUSE_CENTS;
  for (const [key, f] of fam) {
    if (f === "none" || f === "other") continue;
    const [d, m] = key.split(":");
    if (fam.get(`${Number(d) - 1}:${m}`) === f) cents += VARIETY_PROTEIN_STREAK_CENTS;
    if (m === "dinner" && fam.get(`${d}:lunch`) === f) cents += VARIETY_PROTEIN_STREAK_CENTS;
  }
  if (!skipCuisineStreak) {
    const dinners = slots.filter((s) => s.mealType === "dinner").sort((a, b) => a.dayIndex - b.dayIndex);
    for (let i = 2; i < dinners.length; i++) {
      const c = dinners[i].recipe.cuisine;
      if (dinners[i - 1].recipe.cuisine === c && dinners[i - 2].recipe.cuisine === c) cents += VARIETY_CUISINE_STREAK_CENTS;
    }
  }
  return cents;
}

/* -------------------------------- recipe filters ---------------------------- */
const DIET_REQUIRES: Record<string, string> = { vegetarian: "vegetarian", vegan: "vegan", pescatarian: "pescatarian", gluten_free: "gluten_free", dairy_free: "dairy_free", high_protein: "high_protein", low_carb: "low_carb", kid_friendly: "kid_friendly" };

/** Drops ad items whose name names one of the household's allergens. */
export function safeDeals<T extends { rawName: string }>(deals: T[], allergens: readonly string[]): T[] {
  return allergens.length ? deals.filter((d) => !dealUnsafeFor(d.rawName, allergens)) : deals;
}

/**
 * True when a recipe is safe for every allergen. Two independent checks, both must pass: the recipe's
 * stored allergen-free tag (decided when the library was seeded) and a live look at every ingredient,
 * optional ones included, plus hidden sources named in notes. A stale or mistagged database row can
 * never put an allergen on the plan.
 */
export function recipeSafeFor(r: Pick<PlanRecipe, "name" | "description" | "dietTags" | "ingredients">, allergens: readonly string[], catalog: PlanCatalog): boolean {
  const ids = allergens.filter(isAllergenId);
  if (!ids.length) return true;
  if (ids.some((a) => !r.dietTags.includes(ALLERGEN_FREE_TAG[a]))) return false;
  const contains = recipeAllergens({ name: r.name, description: r.description, ingredients: r.ingredients.map((i) => ({ id: i.canonicalId, optional: i.optional, note: i.note })) }, catalog);
  // An ingredient missing from the catalog can't be checked, so it is not safe.
  if (r.ingredients.some((i) => !catalog[i.canonicalId])) return false;
  return !ids.some((a) => contains.has(a));
}

/** Weeks start on Sunday, so day 0 and day 6 are the weekend. */
export const isWeekendDay = (dayIndex: number) => dayIndex === 0 || dayIndex === 6;
/** True when the household chose a hard cap: the amount due at the register is a limit, not a goal. */
export const hardCapOn = (c: { hardCap?: boolean }) => c.hardCap === true;
export const weekendSpecialsOn = (c: { weekendSpecials?: boolean }) => c.weekendSpecials !== false;

/** Minutes a recipe ties you to the kitchen: a slow cooker only counts its hands-on prep. */
export function activeMinutes(r: Pick<PlanRecipe, "prepMinutes" | "cookMinutes" | "dietTags">): number {
  return r.dietTags.includes("slow_cooker") ? r.prepMinutes : r.prepMinutes + r.cookMinutes;
}

/** The time limit for one slot: the household's limit, stretched for weekend dinners when specials are on. */
export function slotMinuteLimit(c: PlanInput["constraints"], dayIndex: number, mealType: string): number {
  return mealType === "dinner" && weekendSpecialsOn(c) && isWeekendDay(dayIndex) ? Math.max(c.maxPrepMinutes, WEEKEND_DINNER_MAX_MINUTES) : c.maxPrepMinutes;
}

export const fitsSlotTime = (r: PlanRecipe, c: PlanInput["constraints"], dayIndex: number, mealType: string) => activeMinutes(r) <= slotMinuteLimit(c, dayIndex, mealType);

/** A recipe that is a weekend-worthy treat: steaks, roasts, braises. */
export const isSpecial = (r: Pick<PlanRecipe, "dietTags">) => r.dietTags.includes("special");

/**
 * Diet, allergen, dislike and time filters. Without a day, a recipe passes the time check if it fits any
 * slot of the week (a long roast fits a weekend dinner); with a day, it must fit that slot.
 */
export function recipeAllowed(r: PlanRecipe, c: PlanInput["constraints"], catalog: PlanCatalog, exclude: Set<string>, dayIndex?: number): boolean {
  if (exclude.has(r.id)) return false;
  const minutesLimit = dayIndex !== undefined ? slotMinuteLimit(c, dayIndex, r.mealType) : r.mealType === "dinner" && weekendSpecialsOn(c) && c.days >= 1 ? Math.max(c.maxPrepMinutes, WEEKEND_DINNER_MAX_MINUTES) : c.maxPrepMinutes;
  if (activeMinutes(r) > minutesLimit) return false;
  for (const d of c.dietTags) {
    const need = DIET_REQUIRES[d];
    if (need && need !== "high_protein" && need !== "low_carb" && !r.dietTags.includes(need)) return false;
  }
  if (!recipeSafeFor(r, c.allergens, catalog)) return false;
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
    const regular = (regularUnitPrice(item, offer?.deal ?? null).micros / 1_000_000) * 100;
    const inPantry = (pantry[item.id] ?? 0) >= qty;
    const lineCost = inPantry ? 0 : unit * qty;
    const lineRetail = inPantry ? 0 : Math.max(regular, unit) * qty;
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
type Ctx = { budgetCents: number; people: number; budgetPerServing: number; targetPerMeal: Record<string, MacroTargets>; macroTargets: MacroTargets; mealGoals: Record<string, number> };

/**
 * How far macros miss the targets. Calories inside the comfort band (a bit under to slightly over)
 * cost nothing, so the planner is free to pick for taste and price there; protein counts only when
 * it falls more than 10 % short.
 */
export function macroPenalty(m: MacroTargets, t: MacroTargets): number {
  const ratio = m.calories / Math.max(1, t.calories);
  const cal = ratio < 1 - CALORIE_BAND.under ? 1 - CALORIE_BAND.under - ratio : ratio > 1 + CALORIE_BAND.over ? ratio - 1 - CALORIE_BAND.over : 0;
  const prot = Math.max(0, (t.proteinG * 0.9 - m.proteinG) / Math.max(1, t.proteinG));
  return cal * 0.6 + prot * 0.8;
}

type SlotVariety = {
  uses: number;
  limit: number;
  recent: boolean;
  proteinStreak: boolean;
  proteinUses: number;
  cuisineStreak: boolean;
  newCuisine: boolean;
  weekendSpecial?: boolean;
  prefBonus?: number;
};

function slotScore(e: RecipeEval, mealType: string, ctx: Ctx, v: SlotVariety, rand: () => number): number {
  // Judge each recipe at the portion it would be served at, so a light, cheap recipe pays for the extra food it needs.
  const portion = idealPortion(e.macrosPerServing.calories, ctx.mealGoals[mealType] ?? 0);
  const costTerm = (e.costCentsPerServing * portion) / Math.max(50, ctx.budgetPerServing); // 1.0 == exactly on budget
  const macro = macroPenalty(scaleMacros(e.macrosPerServing, portion), ctx.targetPerMeal[mealType] ?? ctx.macroTargets);
  const repeat = v.uses >= v.limit ? 99 : v.uses * (MAIN_MEALS.has(mealType) ? 1.2 : 0.2);
  const variety = (v.recent ? 1.5 : 0) + (v.proteinStreak ? 0.3 : 0) + Math.max(0, v.proteinUses - 2) * 0.15 + (v.cuisineStreak ? 0.15 : 0) - (v.newCuisine ? 0.12 : 0);
  // A weekend special earns the same credit the plan objective gives it, per serving, plus a nudge.
  const special = v.weekendSpecial ? WEEKEND_SPECIAL_BONUS + weekendSpecialCreditCents(e.costCentsPerServing * portion * ctx.people, ctx.budgetCents) / ctx.people / Math.max(50, ctx.budgetPerServing) : 0;
  return -costTerm * 1.0 + e.dealShare * 0.9 - macro * 0.35 + e.sponsorBoost - repeat - variety + special + (v.prefBonus ?? 0) + (rand() - 0.5) * CREATIVITY_JITTER;
}

function mulberry32(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ----------------------------------- solve ---------------------------------- */
export function solvePlan(rawInput: PlanInput): PlanResult {
  const c = rawInput.constraints;
  // Ad items that name an allergen (fish sauce, Caesar dressing) are never bought for this household.
  const input: PlanInput = { ...rawInput, deals: safeDeals(rawInput.deals, c.allergens) };
  const meals = mealTypesFor(c.mealsPerDay);
  const exclude = new Set(input.excludeRecipeIds ?? []);
  const allowed = input.recipes.filter((r) => recipeAllowed(r, c, input.catalog, exclude));
  const pinned = new Map((input.pinned ?? []).map((p) => [`${p.dayIndex}:${p.mealType}`, p.recipeId]));
  const rand = mulberry32(input.seed ?? 42);
  const recent = new Set(input.recentRecipeIds ?? []);
  const macroTargets = c.macroTargets ?? DEFAULT_MACROS;
  const weightSum = meals.reduce((s, m) => s + MEAL_WEIGHTS[m], 0);
  const targetPerMeal: Record<string, MacroTargets> = Object.fromEntries(meals.map((m) => [m, scaleMacros(macroTargets, MEAL_WEIGHTS[m] / weightSum)]));
  const people = Math.max(1, c.householdSize);
  const leftoverDay = leftoverNightDay(c);
  const totalServings = (c.days * meals.length - (leftoverDay >= 0 ? 1 : 0)) * people;
  const mealGoals = mealCalorieGoals(c.mealsPerDay, macroTargets);
  const ctx: Ctx = { budgetCents: c.budgetCents, people, budgetPerServing: c.budgetCents / totalServings, targetPerMeal, macroTargets, mealGoals };
  // Recipes are chosen at normal plates; portions are enlarged afterwards, within budget (see below).
  const slotFor = (dayIndex: number, mealType: string, e: RecipeEval, portion = 1) => toSlot(dayIndex, mealType, e, people, portion);

  const byChain = bestDealsByChain(input.deals, input.sponsorships);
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

    // Greedy construction, with a hard per-recipe repeat limit and soft protein/cuisine rotation.
    const limits: Record<string, number> = Object.fromEntries(meals.map((m) => [m, repeatLimit(new Set(byMeal[m].map((e) => e.recipe.id)).size, c.days, m)]));
    const uses = new Map<string, number>();
    const familyOf = (e: RecipeEval) => proteinFamily(e.recipe, input.catalog);
    const familyUses = new Map<string, number>();
    const slotFamily = new Map<string, string>();
    const slots: PlannedSlot[] = [];
    const candidatesBySlot: Record<string, string[]> = {};
    for (let day = 0; day < c.days; day++) {
      for (const m of meals) {
        const key = `${day}:${m}`;
        if (day === leftoverDay && m === "dinner") continue; // leftovers night: nothing to plan or buy
        // Long recipes only where the slot allows them (weekend dinners); a pinned recipe always stays.
        const fitting = byMeal[m].filter((e) => pinned.get(key) === e.recipe.id || fitsSlotTime(e.recipe, c, day, m));
        const pool = fitting.length ? fitting : byMeal[m];
        const weekendDinner = m === "dinner" && weekendSpecialsOn(c) && isWeekendDay(day);
        const specialsSoFar = slots.some((s) => s.mealType === "dinner" && isSpecial(s.recipe));
        const dinnerCuisines = m === "dinner" ? slots.filter((s) => s.mealType === "dinner" && s.dayIndex >= day - 2).map((s) => s.recipe.cuisine) : [];
        const mainCuisines = new Set(slots.filter((s) => MAIN_MEALS.has(s.mealType)).map((s) => s.recipe.cuisine));
        const scored = pool.map((e) => {
          if (pinned.get(key) === e.recipe.id) return { e, s: 1e6 };
          const f = familyOf(e);
          const main = MAIN_MEALS.has(m) && f !== "none" && f !== "other";
          const v: SlotVariety = {
            uses: uses.get(e.recipe.id) ?? 0,
            limit: limits[m],
            recent: MAIN_MEALS.has(m) && recent.has(e.recipe.id),
            proteinStreak: main && (slotFamily.get(`${day - 1}:${m}`) === f || (m === "dinner" && slotFamily.get(`${day}:lunch`) === f)),
            proteinUses: main ? familyUses.get(f) ?? 0 : 0,
            cuisineStreak: cuisineStreakApplies(c) && dinnerCuisines.length >= 2 && dinnerCuisines.every((cu) => cu === e.recipe.cuisine),
            newCuisine: cuisineStreakApplies(c) && MAIN_MEALS.has(m) && !mainCuisines.has(e.recipe.cuisine),
            weekendSpecial: weekendDinner && !specialsSoFar && isSpecial(e.recipe),
            prefBonus: cookingPrefSlotBonus(e.recipe, m, c),
          };
          return { e, s: slotScore(e, m, ctx, v, rand) };
        }).sort((a, b) => b.s - a.s);
        const pick = scored[0].e;
        uses.set(pick.recipe.id, (uses.get(pick.recipe.id) ?? 0) + 1);
        const f = familyOf(pick);
        if (MAIN_MEALS.has(m)) { slotFamily.set(key, f); familyUses.set(f, (familyUses.get(f) ?? 0) + 1); }
        // Alternatives: best-scoring recipes that are not already on the plan.
        candidatesBySlot[key] = scored.filter((x) => x.e.recipe.id === pick.recipe.id || (uses.get(x.e.recipe.id) ?? 0) < limits[m]).slice(0, CANDIDATES_PER_SLOT).map((x) => x.e.recipe.id);
        slots.push(slotFor(day, m, pick));
      }
    }
    // Local search on true (package-rounded) cost plus the variety penalty. Only clearly better swaps
    // replace a pick, so the variety the greedy pass found is not ground back down to the cheapest week.
    let current = assemble(slots, subset, prices, input, candidatesBySlot, ctx, recent);
    for (let pass = 0; pass < 4; pass++) {
      let improved = false;
      for (let i = 0; i < slots.length; i++) {
        const key = `${slots[i].dayIndex}:${slots[i].mealType}`;
        if (pinned.has(key)) continue;
        for (const altId of candidatesBySlot[key]) {
          if (altId === slots[i].recipe.id) continue;
          const count = slots.filter((s) => s.recipe.id === altId).length;
          if (count >= limits[slots[i].mealType]) continue;
          const alt = evals.get(altId)!;
          if (!fitsSlotTime(alt.recipe, c, slots[i].dayIndex, slots[i].mealType)) continue;
          const trial = slots.slice();
          trial[i] = slotFor(slots[i].dayIndex, slots[i].mealType, alt);
          const res = assemble(trial, subset, prices, input, candidatesBySlot, ctx, recent);
          // Creative leeway only while the week fits the budget; over budget, every saving counts.
          if (res.objective < current.objective - (current.overBudget || res.overBudget ? 1 : LOCAL_SEARCH_MIN_GAIN_CENTS)) { slots[i] = trial[i]; current = res; improved = true; }
        }
      }
      if (!improved) break;
    }
    // Hard cap: if the register total is still over, swap in cheaper recipes first (cheapest few per meal, true
    // package-rounded cost each step), then, only if that is not enough, trim plates a quarter at a time down to
    // MIN_HARD_CAP_PORTION. Nothing here runs unless the household turned the hard cap on.
    if (hardCapOn(c) && current.totalCents > c.budgetCents) {
      for (let guard = 0; guard < slots.length * 3 && current.totalCents > c.budgetCents; guard++) {
        let bestTrial: { i: number; slot: PlannedSlot; res: PlanResult } | null = null;
        for (let i = 0; i < slots.length; i++) {
          if (pinned.has(`${slots[i].dayIndex}:${slots[i].mealType}`)) continue;
          const portion = slots[i].servings / people;
          const cheapest = byMeal[slots[i].mealType].slice().sort((a, b) => a.costCentsPerServing - b.costCentsPerServing).slice(0, 8);
          for (const alt of cheapest) {
            if (alt.recipe.id === slots[i].recipe.id) continue;
            if (slots.filter((x) => x.recipe.id === alt.recipe.id).length >= limits[slots[i].mealType]) continue;
            if (!fitsSlotTime(alt.recipe, c, slots[i].dayIndex, slots[i].mealType)) continue;
            const trialSlot = slotFor(slots[i].dayIndex, slots[i].mealType, alt, portion);
            const trial = slots.slice(); trial[i] = trialSlot;
            const res = assemble(trial, subset, prices, input, candidatesBySlot, ctx, recent);
            if (res.totalCents < (bestTrial?.res.totalCents ?? current.totalCents)) bestTrial = { i, slot: trialSlot, res };
          }
        }
        if (!bestTrial) break;
        slots[bestTrial.i] = bestTrial.slot;
        current = bestTrial.res;
      }
      // Still over after single-slot swaps: try evicting one expensive bottle/item at a time across all slots
      // holding it (up to 4), so shared staples like honey or a second oil can actually leave the basket.
      for (let guard = 0; guard < 6 && current.totalCents > c.budgetCents; guard++) {
        const priceyLines = current.list
          .filter((l) => !l.fromPantry && l.canonicalId && l.estPriceCents >= 150)
          .slice()
          .sort((a, b) => b.estPriceCents - a.estPriceCents)
          .slice(0, 10);
        let bestTrial: { slots: PlannedSlot[]; res: PlanResult } | null = null;
        for (const line of priceyLines) {
          const targetId = line.canonicalId;
          if (!targetId) continue;
          const holders: number[] = [];
          for (let i = 0; i < slots.length; i++) {
            if (slots[i].recipe.ingredients.some((ing) => !ing.optional && ing.canonicalId === targetId)) holders.push(i);
          }
          if (!holders.length || holders.length > 4 || holders.some((i) => pinned.has(`${slots[i].dayIndex}:${slots[i].mealType}`))) continue;
          const holderSet = new Set(holders);
          const trial = slots.slice();
          const used = new Map<string, number>();
          for (const s of trial) used.set(s.recipe.id, (used.get(s.recipe.id) ?? 0) + 1);
          const usedIngs = new Set<string>();
          for (let i = 0; i < trial.length; i++) {
            if (holderSet.has(i)) continue;
            for (const ing of trial[i].recipe.ingredients) if (!ing.optional) usedIngs.add(ing.canonicalId);
          }
          let possible = true;
          for (const idx of holders) {
            const cur = trial[idx];
            used.set(cur.recipe.id, Math.max(0, (used.get(cur.recipe.id) ?? 1) - 1));
            const portion = cur.servings / people;
            let bestAlt: (typeof byMeal)[string][number] | null = null;
            let bestScore = Infinity;
            for (const alt of byMeal[cur.mealType]) {
              if (alt.recipe.id === cur.recipe.id) continue;
              if ((used.get(alt.recipe.id) ?? 0) >= limits[cur.mealType]) continue;
              if (!fitsSlotTime(alt.recipe, c, cur.dayIndex, cur.mealType)) continue;
              if (alt.recipe.ingredients.some((ing) => !ing.optional && ing.canonicalId === targetId)) continue;
              let newPkgCents = 0;
              for (const ing of alt.recipe.ingredients) {
                if (ing.optional || usedIngs.has(ing.canonicalId)) continue;
                const item = input.catalog[ing.canonicalId];
                if (!item || !item.pantryStaple) continue;
                if ((input.pantry[ing.canonicalId] ?? 0) >= ing.qty) continue;
                const offer = prices[item.id];
                const unit = offer ? (offer.pricePerUnitMicros / 1_000_000) * 100 : (item.baselinePricePerUnitMicros / 1_000_000) * 100;
                newPkgCents += unit * item.typicalPackageQty;
              }
              const score = alt.costCentsPerServing * portion + newPkgCents;
              if (score < bestScore) { bestScore = score; bestAlt = alt; }
            }
            if (!bestAlt) { possible = false; break; }
            trial[idx] = slotFor(cur.dayIndex, cur.mealType, bestAlt, portion);
            used.set(bestAlt.recipe.id, (used.get(bestAlt.recipe.id) ?? 0) + 1);
            for (const ing of bestAlt.recipe.ingredients) if (!ing.optional) usedIngs.add(ing.canonicalId);
          }
          if (!possible) continue;
          const res = assemble(trial, subset, prices, input, candidatesBySlot, ctx, recent);
          if (res.totalCents < (bestTrial?.res.totalCents ?? current.totalCents)) bestTrial = { slots: trial, res };
        }
        if (!bestTrial) break;
        for (let i = 0; i < slots.length; i++) slots[i] = bestTrial.slots[i];
        current = bestTrial.res;
      }
      // Still over: smaller plates, most expensive calories first.
      for (let guard = 0; guard < slots.length * 4 && current.totalCents > c.budgetCents; guard++) {
        let bestTrial: { i: number; slot: PlannedSlot; res: PlanResult } | null = null;
        for (let i = 0; i < slots.length; i++) {
          if (pinned.has(`${slots[i].dayIndex}:${slots[i].mealType}`)) continue;
          const portion = slots[i].servings / people;
          if (portion - PORTION_STEP < MIN_HARD_CAP_PORTION - 1e-9) continue;
          const e = evals.get(slots[i].recipe.id);
          if (!e) continue;
          const trialSlot = slotFor(slots[i].dayIndex, slots[i].mealType, e, portion - PORTION_STEP);
          const trial = slots.slice(); trial[i] = trialSlot;
          const res = assemble(trial, subset, prices, input, candidatesBySlot, ctx, recent);
          if (res.totalCents < (bestTrial?.res.totalCents ?? current.totalCents)) bestTrial = { i, slot: trialSlot, res };
        }
        if (!bestTrial) break;
        slots[bestTrial.i] = bestTrial.slot;
        current = bestTrial.res;
      }
    }
    // Alternatives offered to the AI review and the UI: only recipes that would not break the repeat limit
    // on the final plan, topped up from the whole filtered library so every slot keeps real choices.
    const finalUses = new Map<string, number>();
    for (const s of slots) finalUses.set(s.recipe.id, (finalUses.get(s.recipe.id) ?? 0) + 1);
    const finalCandidates: Record<string, string[]> = {};
    for (const s of slots) {
      const key = `${s.dayIndex}:${s.mealType}`;
      const ok = (id: string) => id !== s.recipe.id && (finalUses.get(id) ?? 0) < limits[s.mealType] && fitsSlotTime(evals.get(id)!.recipe, c, s.dayIndex, s.mealType);
      const byCost = byMeal[s.mealType].slice().sort((a, b) => a.costCentsPerServing - b.costCentsPerServing).map((e) => e.recipe.id);
      finalCandidates[key] = [...new Set([s.recipe.id, ...(candidatesBySlot[key] ?? []).filter(ok), ...byCost.filter(ok)])].slice(0, CANDIDATES_PER_SLOT);
    }
    current = { ...current, candidatesBySlot: finalCandidates };
    // Bigger plates: grow portions a quarter at a time toward each meal's calorie goal, cheapest extra
    // calories first (spread across the week), checking the real package-rounded list cost each step and
    // never going over budget. Budget wins over calories; describePlan says what the gap would cost.
    const blocked = new Set<number>();
    for (let guard = 0; guard < slots.length * 8; guard++) {
      let best = -1, bestScore = Infinity;
      for (let i = 0; i < slots.length; i++) {
        if (blocked.has(i)) continue;
        const e = evals.get(slots[i].recipe.id)!;
        const portion = slots[i].servings / people;
        if (portion + PORTION_STEP > idealPortion(e.macrosPerServing.calories, mealGoals[slots[i].mealType] ?? 0) + 1e-9) continue;
        const score = (e.costCentsPerServing / Math.max(1, e.macrosPerServing.calories)) * (1 + (portion - 1) * 2);
        if (score < bestScore) { bestScore = score; best = i; }
      }
      if (best < 0) break;
      const trial = slots.slice();
      const s = slots[best];
      trial[best] = slotFor(s.dayIndex, s.mealType, evals.get(s.recipe.id)!, s.servings / people + PORTION_STEP);
      const res = assemble(trial, subset, prices, input, finalCandidates, ctx, recent);
      if ((hardCapOn(c) ? res.totalCents : res.weeklyCents) > c.budgetCents) { blocked.add(best); continue; }
      slots[best] = trial[best];
      current = { ...res, candidatesBySlot: finalCandidates };
    }
    if (!bestResult || current.objective < bestResult.objective) bestResult = current;
  }
  if (!bestResult) throw new Error("No recipes satisfy these constraints. Loosen the diet filters, allergens or prep-time limit.");
  return bestResult;
}

function toSlot(dayIndex: number, mealType: string, e: RecipeEval, people: number, portion = 1): PlannedSlot {
  const servings = people * portion;
  const why = portion > 1 ? `${e.why} Served at ${portionLabel(portion)} portions to reach your calorie goal.` : portion < 1 ? `${e.why} Served at ${portionLabel(portion)} portions to stay under your hard cap.` : e.why;
  return { dayIndex, mealType, recipe: e.recipe, servings, costCents: Math.round(e.costCentsPerServing * servings), retailCents: Math.round(e.retailCentsPerServing * servings), dealCoveragePct: e.dealShare, macrosPerServing: e.macrosPerServing, why };
}

function assemble(slots: PlannedSlot[], stores: PlanStore[], prices: PriceIndex, input: PlanInput, candidatesBySlot: Record<string, string[]>, ctx: Ctx, recent: Set<string>): PlanResult {
  const c = input.constraints;
  const list = buildShoppingList(slots, input.catalog, prices, input.pantry, stores);
  const { totalCents, retailCents, savingsCents, staplesCents } = listTotals(list);
  // Budget-relevant cost: perishables in full, staples only for the share this week consumes (min 25%).
  const weekCost = list.reduce((s, l) => s + (l.isStaple ? l.estPriceCents * Math.max(0.25, l.usedFraction) : l.estPriceCents), 0);
  // A store known only by its ZIP centroid has no real distance (it would read 0.0 mi). Its miles are never reported as measured;
  // for ranking only, it is charged a round trip across the search radius so the planner does not favour it for being "free".
  const unlocated = stores.filter((st) => st.locationPrecision !== "exact");
  const travelMiles = stores.filter((st) => st.locationPrecision === "exact").reduce((s, st) => s + st.distanceMiles * 2, 0);
  const planningMiles = travelMiles + unlocated.length * Math.max(1, c.radiusMiles ?? 5) * 2;
  const travelCents = Math.round(planningMiles * TRAVEL_CENTS_PER_MILE) + Math.max(0, stores.length - 1) * EXTRA_STORE_CENTS;
  const perPersonDay = planMacrosPerPersonDay(slots, c);
  const macroPen = macroPenalty(perPersonDay, ctx.macroTargets);
  // The cap is also checked against what the shopper hands over at the register (staples bought in full count in full).
  const cashOver = Math.max(0, totalCents - c.budgetCents);
  const hard = hardCapOn(c);
  // Hard cap: the register total is the limit. Otherwise the budget is about this week's food and the register total only nudges.
  const over = hard ? cashOver : Math.max(0, weekCost - c.budgetCents);
  const dealLines = list.filter((l) => !l.fromPantry);
  const dealCoveragePct = dealLines.length ? dealLines.filter((l) => l.dealId).reduce((s, l) => s + l.estPriceCents, 0) / Math.max(1, totalCents) : 0;
  const cuisines = new Set(slots.filter((s) => MAIN_MEALS.has(s.mealType)).map((s) => s.recipe.cuisine)).size;
  // One weekend special (a steak or a roast) is worth a few dollars of the bill; the budget still wins.
  const specials = weekendSpecialsOn(c) ? slots.filter((s) => s.mealType === "dinner" && isWeekendDay(s.dayIndex) && isSpecial(s.recipe)) : [];
  const special = !specials.length ? 0 : over > 0 ? WEEKEND_SPECIAL_CREDIT_CENTS : weekendSpecialCreditCents(Math.max(...specials.map((s) => s.costCents)), c.budgetCents);
  const spreadBonus = cuisineStreakApplies(c) ? cuisines * CUISINE_SPREAD_CENTS : 0;
  const objective =
    weekCost +
    travelCents +
    over * 2.5 +
    cashOver * (hard ? HARD_CAP_WEIGHT : CASH_OVER_WEIGHT) +
    macroPen * 4000 -
    dealCoveragePct * 1500 +
    varietyPenaltyCents(slots, input.catalog, recent, !cuisineStreakApplies(c)) -
    spreadBonus -
    special +
    cookingPrefPlanCents(slots, c);
  return {
    slots, list, stores, totalCents, retailCents, savingsCents, staplesCents, weeklyCents: Math.round(weekCost), savingsPct: retailCents > 0 ? savingsCents / retailCents : 0, dealCoveragePct,
    macrosPerPersonPerDay: roundMacros(perPersonDay), travelMiles: Math.round(travelMiles * 10) / 10, unlocatedStoreNames: unlocated.map((st) => st.name), budgetCents: c.budgetCents, overBudget: over > 0, hardCap: hard, capMet: !hard || cashOver === 0,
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
  parts.push(`${constraints.days} days of ${mealTypesFor(constraints.mealsPerDay).length} meals a day for ${people}${leftoverNightDay(constraints) >= 0 ? ", with the last dinner set aside as leftovers night," : ""} comes to ${(weekly / 100).toFixed(2)} dollars of groceries${res.staplesCents > 0 ? ` plus ${(res.staplesCents / 100).toFixed(2)} in pantry staples (oil, spices, grains) that will last for weeks` : ""}${res.overBudget ? `; counting the share of staples you use this week (${(res.weeklyCents / 100).toFixed(2)}) that runs over your ${(constraints.budgetCents / 100).toFixed(0)} dollar budget, so the plan leans on the cheapest proteins on sale` : `; ${(res.weeklyCents / 100).toFixed(2)} counts toward your ${(constraints.budgetCents / 100).toFixed(0)} dollar budget once staples are spread over the weeks they last`}.`);
  if (storeNames.length) parts.push(`Shop ${storeNames.length === 1 ? storeNames[0] : storeNames.slice(0, -1).join(", ") + " and " + storeNames.at(-1)} (${res.travelMiles} mi round trip total).`);
  if (topDeals.length) parts.push(`The menu leans on this week's steepest discounts: ${topDeals.map((d) => `${d.label} at ${d.storeName.split(" – ")[0]}`).join("; ")}.`);
  parts.push(`${Math.round(res.dealCoveragePct * 100)}% of the basket is on sale, saving ${(res.savingsCents / 100).toFixed(2)} dollars (${Math.round(res.savingsPct * 100)}%) versus regular prices.`);
  const tips: string[] = [];
  const leftoverDay = leftoverNightDay(constraints);
  if (leftoverDay >= 0) tips.push("The last dinner of the week is leftovers night: nothing is planned or on the list for it, so eat up what's in the fridge.");
  const weekendSpecial = res.slots.find((s) => s.mealType === "dinner" && isWeekendDay(s.dayIndex) && isSpecial(s.recipe));
  if (weekendSpecial) tips.push(`${weekendSpecial.recipe.name} is this week's ${weekendSpecial.dayIndex === 0 ? "Sunday" : "Saturday"} special${activeMinutes(weekendSpecial.recipe) > constraints.maxPrepMinutes ? `; it takes about ${Math.round(activeMinutes(weekendSpecial.recipe) / 15) * 15} minutes, so start it early` : ""}.`);
  const loyalty = res.list.filter((l) => /needs .*card|needs .*program|needs .*rewards|needs .*club|needs loyalty/i.test(l.detail));
  if (loyalty.length) tips.push(`${loyalty.length} item${loyalty.length > 1 ? "s" : ""} require a store loyalty card; sign up free at the service desk or in the store app before checkout.`);
  const coupons = res.list.filter((l) => /digital coupon/i.test(l.detail));
  if (coupons.length) tips.push(`Clip ${coupons.length} digital coupon${coupons.length > 1 ? "s" : ""} in the store app before you go.`);
  const bogo = res.list.filter((l) => /BOGO/.test(l.detail));
  if (bogo.length) tips.push(`BOGO items are counted in pairs on your list; freeze the extra ${bogo[0].label.toLowerCase()} for next week.`);
  const repeats = new Map<string, { n: number; main: boolean }>();
  for (const s of res.slots) {
    const cur = repeats.get(s.recipe.name) ?? { n: 0, main: false };
    repeats.set(s.recipe.name, { n: cur.n + 1, main: cur.main || MAIN_MEALS.has(s.mealType) });
  }
  const twice = [...repeats.entries()].filter(([, r]) => r.n > 1);
  const mainTwice = twice.find(([, r]) => r.main);
  const sideTwice = twice.find(([, r]) => !r.main);
  if (mainTwice) tips.push(`Cook ${mainTwice[0]} once and portion it for both meals; it reheats well.`);
  else if (sideTwice) tips.push(`Make a double batch of ${sideTwice[0]}; it covers two days.`);
  const calorieTip = budgetCalorieTip(res, constraints);
  if (calorieTip) tips.push(calorieTip);
  if (res.macrosPerPersonPerDay.proteinG < (constraints.macroTargets?.proteinG ?? 0) * 0.9) tips.push("Protein lands a little under target; add a hard-boiled egg or Greek yogurt as a snack on heavy training days.");
  if (constraints.cuisinePrefs?.length) {
    const mainSlots = res.slots.filter((s) => MAIN_MEALS.has(s.mealType));
    const matched = mainSlots.filter((s) => matchesCookingStyle(s.recipe, constraints.cuisinePrefs)).length;
    const names = constraints.cuisinePrefs.slice(0, 2).map(styleLabel).join(" & ");
    if (mainSlots.length > 0 && matched < mainSlots.length && constraints.adventurousness === "stick") {
      tips.push(`Matched ${matched} of ${mainSlots.length} main meals to ${names}; the rest use this week's steepest deals to keep variety and budget on track.`);
    } else if (mainSlots.length > 0 && matched > 0) {
      tips.push(`Tailored around ${names} (${matched} of ${mainSlots.length} main meals)${constraints.cookingSkill && constraints.cookingSkill !== "everyday" ? ` with "${skillLabel(constraints.cookingSkill)}" prep` : ""}.`);
    }
  } else if (constraints.cookingSkill && constraints.cookingSkill !== "everyday") {
    tips.push(`Meals are ranked for "${skillLabel(constraints.cookingSkill)}" kitchen prep.`);
  }
  tips.push(`Prices are estimates from the circulars; items marked "regular price (est.)" were not on sale this week.`);
  return { explanation: parts.join(" "), tips: tips.slice(0, 5) };
}

/**
 * When the budget kept portions below what the calorie goal calls for, say so and price the gap:
 * how much more a week the full portions would cost and where calories would land.
 */
export function budgetCalorieTip(res: Pick<PlanResult, "slots" | "macrosPerPersonPerDay">, c: PlanInput["constraints"]): string | null {
  const target = c.macroTargets?.calories ?? 0;
  if (!target || res.macrosPerPersonPerDay.calories >= target * (1 - CALORIE_BAND.under)) return null;
  const goals = mealCalorieGoals(c.mealsPerDay, c.macroTargets);
  const people = Math.max(1, c.householdSize);
  let extraCents = 0, extraKcal = 0;
  for (const s of res.slots) {
    const kcal = s.macrosPerServing.calories;
    const gap = idealPortion(kcal, goals[s.mealType] ?? 0) - s.servings / people;
    if (gap <= 1e-9 || s.servings <= 0) continue;
    extraCents += gap * people * (s.costCents / s.servings);
    extraKcal += gap * people * kcal;
  }
  if (extraCents < 100) return null;
  const withMore = Math.round((res.macrosPerPersonPerDay.calories + extraKcal / (Math.max(1, c.days) * people)) / 10) * 10;
  return `Portions were kept smaller to fit your ${(c.budgetCents / 100).toFixed(0)} dollar budget, so meals average about ${Math.round(res.macrosPerPersonPerDay.calories / 10) * 10} calories a day against your ${target} target. About ${Math.ceil(extraCents / 100)} dollars more a week would bring that to roughly ${withMore}.`;
}
export { listTotals, type ListLine };
export const heavyDiscount = HEAVY_DISCOUNT;