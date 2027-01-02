import { cookingPrefSlotBonus } from "@/lib/planner/cooking-prefs";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { MealPlan, MealPlanSlot, PlanConstraints, Profile, Recipe } from "@/db/schema";
import { newId } from "@/lib/ids";
import { generateMealPlan, loadCatalog, loadRecipes, loadActiveDeals, loadPantry, loadSponsorships, loadStoresForZip, buildShoppingList, listTotals } from "@/lib/planner";
import { bestDealsByChain, buildPriceIndex } from "@/lib/planner/pricing";
import { evaluateRecipe, recipeAllowed, recipeSafeFor, safeDeals, mealTypesFor, proteinFamily, idealPortion, mealCalorieGoals, portionLabel, planMacrosPerPersonDay } from "@/lib/planner/solver";
import { mergeAllergens } from "@/data/allergens";
import { RECIPES } from "@/data/recipes";
import { roundMacros } from "@/lib/nutrition";
import type { PlanCatalog, PlanRecipe, PlannedSlot } from "@/lib/planner/types";
import { UserError } from "./users";
import { catalogForZip } from "@/lib/benchmarks";
import { track } from "./events";

export function constraintsFromProfile(p: Profile): PlanConstraints {
  if (!p.zip) throw new UserError(400, "Set your ZIP code first");
  return {
    days: 7, mealsPerDay: p.mealsPerDay, householdSize: p.householdSize, budgetCents: p.weeklyBudgetCents, dietTags: p.dietTags, allergens: p.allergens, dislikes: p.dislikes,
    macroTargets: p.macroTargets ?? null, maxStores: p.maxStores, maxPrepMinutes: p.maxPrepMinutes, radiusMiles: p.radiusMiles, zip: p.zip,
    leftoverNight: p.leftoverNight, weekendSpecials: p.weekendSpecials, hardCap: p.hardCap,
    cuisinePrefs: p.cuisinePrefs, cookingSkill: p.cookingSkill, adventurousness: p.adventurousness,
  };
}

export type PlanView = { plan: MealPlan; slots: (MealPlanSlot & { recipe: Recipe })[]; days: { dayIndex: number; label: string; slots: (MealPlanSlot & { recipe: Recipe })[] }[] };

export async function activePlan(householdId: string): Promise<PlanView | null> {
  const db = await getDb();
  const [plan] = await db.select().from(schema.mealPlans).where(and(eq(schema.mealPlans.householdId, householdId), inArray(schema.mealPlans.status, ["active", "completed"]))).orderBy(desc(schema.mealPlans.createdAt)).limit(1);
  if (!plan) return null;
  return planView(plan);
}

export async function planById(householdId: string, planId: string): Promise<PlanView> {
  const db = await getDb();
  const [plan] = await db.select().from(schema.mealPlans).where(and(eq(schema.mealPlans.id, planId), eq(schema.mealPlans.householdId, householdId)));
  if (!plan) throw new UserError(404, "Plan not found");
  return planView(plan);
}

async function planView(plan: MealPlan): Promise<PlanView> {
  const db = await getDb();
  const rows = await db.select({ slot: schema.mealPlanSlots, recipe: schema.recipes }).from(schema.mealPlanSlots).innerJoin(schema.recipes, eq(schema.recipes.id, schema.mealPlanSlots.recipeId)).where(eq(schema.mealPlanSlots.planId, plan.id)).orderBy(asc(schema.mealPlanSlots.dayIndex));
  const order = ["breakfast", "lunch", "dinner", "snack"];
  const slots = rows.map((r) => ({ ...r.slot, recipe: r.recipe })).sort((a, b) => a.dayIndex - b.dayIndex || order.indexOf(a.mealType) - order.indexOf(b.mealType));
  const start = new Date(plan.weekStart);
  const days = Array.from({ length: plan.constraints.days }, (_, i) => {
    const d = new Date(start); d.setDate(start.getDate() + i);
    return { dayIndex: i, label: d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }), slots: slots.filter((s) => s.dayIndex === i) };
  });
  return { plan, slots, days };
}

export async function createPlanForViewer(opts: { householdId: string; userId: string; profile: Profile; useAi?: boolean; overrides?: Partial<PlanConstraints>; keepRecipeIds?: string[] }) {
  const base = { ...constraintsFromProfile(opts.profile), ...(opts.overrides ?? {}) };
  // The plan feeds the whole household, so it avoids every member's allergens, not just the viewer's.
  const constraints = { ...base, allergens: mergeAllergens(base.allergens, await householdAllergens(opts.householdId)) };
  const previous = await activePlan(opts.householdId);
  // "Regenerate" keeps the meals the user pinned, avoids the ones they swapped away.
  const pinned = previous && opts.keepRecipeIds?.length ? previous.slots.filter((s) => opts.keepRecipeIds!.includes(s.recipeId)).map((s) => ({ dayIndex: s.dayIndex, mealType: s.mealType, recipeId: s.recipeId })) : undefined;
  // Rotate the menu week to week: last plan's recipes are de-prioritised unless the user kept them.
  const kept = new Set(opts.keepRecipeIds ?? []);
  const recentRecipeIds = previous ? [...new Set(previous.slots.map((s) => s.recipeId))].filter((id) => !kept.has(id)) : undefined;
  const res = await generateMealPlan({ householdId: opts.householdId, userId: opts.userId, constraints, excludedStoreIds: opts.profile.excludedStoreIds, useAi: opts.useAi, pinned, recentRecipeIds, seed: Date.now() % 100000 });
  await track(opts.userId, "plan.generated", { planId: res.planId, totalCents: res.result.totalCents, savingsCents: res.result.savingsCents, stores: res.result.stores.length, ai: Boolean(res.result.aiModel) });
  return res;
}

/** Every allergen any member of the household has ticked. */
export async function householdAllergens(householdId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select({ allergens: schema.profiles.allergens }).from(schema.householdMembers).innerJoin(schema.profiles, eq(schema.profiles.userId, schema.householdMembers.userId)).where(eq(schema.householdMembers.householdId, householdId));
  return mergeAllergens(...rows.map((r) => r.allergens));
}

/**
 * What a swap or a list rebuild needs: the plan's saved constraints with today's household allergens
 * added (an allergy ticked after the plan was made still counts), prices from the plan's stores with
 * allergen-named ad items removed, and the pantry.
 */
async function planContext(plan: MealPlan, householdId: string) {
  const c: PlanConstraints = { ...plan.constraints, allergens: mergeAllergens(plan.constraints.allergens, await householdAllergens(householdId)) };
  const [baseCatalog, recipes, sponsorships, stores] = await Promise.all([loadCatalog(), loadRecipes(), loadSponsorships(), loadStoresForZip(c.zip, c.radiusMiles)]);
  // Typical prices on the same basis as a new plan (BLS regional averages when BENCHMARK_TYPICAL_PRICES is on).
  const catalog = await catalogForZip(baseCatalog, c.zip);
  const planStores = stores.filter((s) => plan.summary.storeIds.includes(s.id));
  const deals = safeDeals(await loadActiveDeals(c.zip, planStores.map((s) => s.chainSlug)), c.allergens);
  const pantry = await loadPantry(householdId, catalog);
  const pricedStores = planStores.length ? planStores : stores.slice(0, 1);
  const prices = buildPriceIndex(catalog, pricedStores, bestDealsByChain(deals, sponsorships), sponsorships);
  return { c, catalog, recipes, recipesById: new Map(recipes.map((r) => [r.id, r])), prices, pantry, planStores: pricedStores };
}

/** Swap one meal for the next-best alternative and rebuild the list (keeping check-offs). */
export async function swapSlot(householdId: string, userId: string, slotId: string, preferRecipeId?: string | null) {
  const db = await getDb();
  const [row] = await db.select({ slot: schema.mealPlanSlots, plan: schema.mealPlans }).from(schema.mealPlanSlots).innerJoin(schema.mealPlans, eq(schema.mealPlans.id, schema.mealPlanSlots.planId)).where(eq(schema.mealPlanSlots.id, slotId));
  if (!row || row.plan.householdId !== householdId) throw new UserError(404, "Meal not found");
  const { plan } = row;
  const view = await planView(plan);
  const { c, catalog, recipes, recipesById, prices, pantry, planStores } = await planContext(plan, householdId);
  const used = new Map<string, number>();
  for (const s of view.slots) used.set(s.recipeId, (used.get(s.recipeId) ?? 0) + 1);
  const exclude = new Set<string>([row.slot.recipeId]);
  const mealType = row.slot.mealType;
  const fits = recipes.filter((r) => (r.mealType === mealType || (mealType === "snack" && r.mealType === "breakfast")) && recipeAllowed(r, c, catalog, exclude, row.slot.dayIndex));
  // Prefer recipes that are not on the plan yet; allow a second appearance only if nothing else fits.
  const fresh = fits.filter((r) => !used.has(r.id));
  const pool = fresh.length ? fresh : fits.filter((r) => (used.get(r.id) ?? 0) < 2);
  const evals = pool.map((r) => evaluateRecipe(r, catalog, prices, pantry)).filter((e): e is NonNullable<typeof e> => Boolean(e));
  if (!evals.length) throw new UserError(400, "No alternative recipes fit your constraints for this meal.");
  const budgetPerServing = c.budgetCents / Math.max(1, c.days * mealTypesFor(c.mealsPerDay).length * c.householdSize);
  // Avoid the protein served at the neighbouring meals (yesterday's and tomorrow's same meal, and the other main meal today).
  const neighbourFamilies = new Set(view.slots.filter((s) => s.id !== row.slot.id && ((s.mealType === mealType && Math.abs(s.dayIndex - row.slot.dayIndex) === 1) || (s.dayIndex === row.slot.dayIndex && s.mealType !== mealType && (s.mealType === "lunch" || s.mealType === "dinner")))).map((s) => recipesById.get(s.recipeId)).filter((r): r is PlanRecipe => Boolean(r)).map((r) => proteinFamily(r, catalog)).filter((f) => f !== "none" && f !== "other"));
  const swapScore = (e: (typeof evals)[number]) => e.dealShare * 0.9 - e.costCentsPerServing / Math.max(50, budgetPerServing) - (neighbourFamilies.has(proteinFamily(e.recipe, catalog)) ? 0.3 : 0) + cookingPrefSlotBonus(e.recipe, mealType, c);
  evals.sort((a, b) => swapScore(b) - swapScore(a));
  let pick = preferRecipeId ? evals.find((e) => e.recipe.id === preferRecipeId) : undefined;
  if (!pick) {
    // Rotate through the top candidates so repeated swaps feel different.
    const top = evals.slice(0, 5);
    pick = top[(row.slot.id.charCodeAt(0) + (view.slots.filter((s) => s.why?.startsWith("Swapped")).length)) % top.length];
  }
  // Size the new recipe to this meal's calorie goal (a light recipe gets a bigger plate).
  const portion = idealPortion(pick.macrosPerServing.calories, mealCalorieGoals(c.mealsPerDay, c.macroTargets)[mealType] ?? 0);
  const servings = Math.max(1, c.householdSize) * portion;
  const portionNote = portion > 1 ? ` Served at ${portionLabel(portion)} portions to reach your calorie goal.` : "";
  await db.update(schema.mealPlanSlots).set({ recipeId: pick.recipe.id, servings, costCents: Math.round(pick.costCentsPerServing * servings), retailCents: Math.round(pick.retailCentsPerServing * servings), dealCoveragePct: pick.dealShare, macros: pick.macrosPerServing, why: `Swapped in: ${pick.why}${portionNote}` }).where(eq(schema.mealPlanSlots.id, slotId));
  await rebuildListFromPlan(plan.id, householdId, userId, { catalog, recipes: recipesById, prices, pantry, planStores });
  await track(userId, "plan.swapped", { planId: plan.id, from: row.slot.recipeId, to: pick.recipe.id });
  return planById(householdId, plan.id);
}

/**
 * Makes the household's active plan safe for today's allergens. Runs when someone saves an allergy and
 * whenever the plan is shown, so a plan made before an allergy was ticked (or before a family member
 * with one joined) can never keep serving it. Each unsafe meal is swapped for a safe one; a meal with no
 * safe alternative is taken off the plan. The new allergens are saved on the plan, so later swaps keep them.
 */
export async function repairPlanAllergens(householdId: string, userId: string): Promise<{ replaced: { from: string; to: string }[]; removed: string[] }> {
  const out = { replaced: [] as { from: string; to: string }[], removed: [] as string[] };
  const view = await activePlan(householdId);
  if (!view) return out;
  const allergens = mergeAllergens(view.plan.constraints.allergens, await householdAllergens(householdId));
  if (!allergens.length) return out;
  // This runs on every plan, list and dashboard view for allergic households, so it only loads the
  // plan's own recipes and their products, not the whole library.
  const { catalog, byId } = await planRecipes(view.slots.map((s) => s.recipeId));
  const unsafe = view.slots.filter((s) => { const r = byId.get(s.recipeId); return !r || !recipeSafeFor(r, allergens, catalog); });
  if (!unsafe.length) return out;
  const db = await getDb();
  await db.update(schema.mealPlans).set({ constraints: { ...view.plan.constraints, allergens } }).where(eq(schema.mealPlans.id, view.plan.id));
  const removedIds: string[] = [];
  for (const s of unsafe) {
    try {
      const after = await swapSlot(householdId, userId, s.id);
      const to = after.slots.find((x) => x.id === s.id)?.recipeId ?? "";
      const check = await planRecipes([to]);
      const r = check.byId.get(to);
      if (r && recipeSafeFor(r, allergens, check.catalog)) { out.replaced.push({ from: s.recipeId, to }); continue; }
    } catch (e) {
      if (!(e instanceof UserError)) console.warn("[plan] allergen swap failed:", (e as Error).message);
    }
    removedIds.push(s.id);
    out.removed.push(s.recipeId);
  }
  if (removedIds.length) {
    await db.delete(schema.mealPlanSlots).where(inArray(schema.mealPlanSlots.id, removedIds));
    const [plan] = await db.select().from(schema.mealPlans).where(eq(schema.mealPlans.id, view.plan.id));
    const ctx = await planContext(plan, householdId);
    await rebuildListFromPlan(plan.id, householdId, userId, { catalog: ctx.catalog, recipes: ctx.recipesById, prices: ctx.prices, pantry: ctx.pantry, planStores: ctx.planStores });
  }
  await track(userId, "plan.allergen_repair", { planId: view.plan.id, allergens, replaced: out.replaced.length, removed: out.removed.length });
  return out;
}

/** Just the given recipes, with their ingredients and the catalog products those use. */
async function planRecipes(ids: string[]): Promise<{ catalog: PlanCatalog; byId: Map<string, PlanRecipe> }> {
  const db = await getDb();
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return { catalog: {}, byId: new Map() };
  const [rows, ings] = await Promise.all([
    db.select().from(schema.recipes).where(inArray(schema.recipes.id, unique)),
    db.select().from(schema.recipeIngredients).where(inArray(schema.recipeIngredients.recipeId, unique)),
  ]);
  const productIds = [...new Set(ings.map((i) => i.canonicalId))];
  const products = productIds.length ? await db.select({ id: schema.canonicalProducts.id, tags: schema.canonicalProducts.tags }).from(schema.canonicalProducts).where(inArray(schema.canonicalProducts.id, productIds)) : [];
  // Only id and tags matter to the allergen check.
  const catalog = Object.fromEntries(products.map((p) => [p.id, p])) as unknown as PlanCatalog;
  const byId = new Map(rows.map((r) => [r.id, { ...r, ingredients: ings.filter((i) => i.recipeId === r.id).map((i) => ({ canonicalId: i.canonicalId, qty: i.qty, optional: i.optional, note: i.note })) } as PlanRecipe]));
  return { catalog, byId };
}

/** The active plan, after making sure no meal on it breaks an allergy anyone in the household has. */
export async function safeActivePlan(householdId: string, userId: string): Promise<PlanView | null> {
  await repairPlanAllergens(householdId, userId).catch((e) => console.error("[plan] allergen check failed:", (e as Error).message));
  return activePlan(householdId);
}

async function rebuildListFromPlan(planId: string, householdId: string, userId: string, ctx: { catalog: Awaited<ReturnType<typeof loadCatalog>>; recipes: Map<string, PlanRecipe>; prices: ReturnType<typeof buildPriceIndex>; pantry: Awaited<ReturnType<typeof loadPantry>>; planStores: Awaited<ReturnType<typeof loadStoresForZip>> }) {
  const db = await getDb();
  const [plan] = await db.select().from(schema.mealPlans).where(eq(schema.mealPlans.id, planId));
  if (!plan) return;
  const slotRows = await db.select().from(schema.mealPlanSlots).where(eq(schema.mealPlanSlots.planId, planId));
  const slots: PlannedSlot[] = slotRows.map((s) => ({ dayIndex: s.dayIndex, mealType: s.mealType, recipe: ctx.recipes.get(s.recipeId)!, servings: s.servings, costCents: s.costCents, retailCents: s.retailCents, dealCoveragePct: s.dealCoveragePct, macrosPerServing: s.macros ?? { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }, why: s.why ?? "" })).filter((s) => s.recipe);
  const lines = buildShoppingList(slots, ctx.catalog, ctx.prices, ctx.pantry, ctx.planStores);
  const totals = listTotals(lines);
  const weeklyCents = Math.round(lines.reduce((s, l) => s + (l.isStaple ? l.estPriceCents * Math.max(0.25, l.usedFraction) : l.estPriceCents), 0));
  const summary = { ...plan.summary, ...totals, weeklyCents, savingsPct: totals.retailCents ? totals.savingsCents / totals.retailCents : 0, dealCoveragePct: lines.filter((l) => l.dealId).reduce((s, l) => s + l.estPriceCents, 0) / Math.max(1, totals.totalCents), macrosPerPersonPerDay: roundMacros(planMacrosPerPersonDay(slots, plan.constraints)) };
  await db.update(schema.mealPlans).set({ summary }).where(eq(schema.mealPlans.id, planId));
  if (!plan.listId) return;
  const existing = await db.select().from(schema.shoppingListItems).where(eq(schema.shoppingListItems.listId, plan.listId));
  const checkedByCanonical = new Map(existing.filter((i) => i.checked && i.canonicalId).map((i) => [i.canonicalId!, i.checkedBy]));
  const isManual = (i: { detail: string | null }) => i.detail === "Added by hand" || (i.detail ?? "").startsWith("From this week's ad");
  const manual = existing.filter(isManual);
  const now = Date.now();
  await db.transaction(async (tx) => {
    await tx.delete(schema.shoppingListItems).where(and(eq(schema.shoppingListItems.listId, plan.listId!), inArray(schema.shoppingListItems.id, existing.filter((i) => !isManual(i)).map((i) => i.id))));
    for (const l of lines) {
      await tx.insert(schema.shoppingListItems).values({ id: newId(), listId: plan.listId!, canonicalId: l.canonicalId, dealId: l.dealId, storeId: l.storeId, storeName: l.storeName, label: l.label, detail: l.detail, qty: l.qty, unitLabel: l.unitLabel, estPriceCents: l.estPriceCents, retailPriceCents: l.retailPriceCents, retailBasis: l.retailBasis, category: l.category, aisle: l.aisle, checked: l.fromPantry || checkedByCanonical.has(l.canonicalId), checkedBy: checkedByCanonical.get(l.canonicalId) ?? null, addedBy: userId, sortOrder: l.sortOrder, updatedAt: now });
    }
    let order = lines.length;
    for (const m of manual) await tx.update(schema.shoppingListItems).set({ sortOrder: order++ }).where(eq(schema.shoppingListItems.id, m.id));
    await tx.update(schema.shoppingLists).set({ version: (await tx.select().from(schema.shoppingLists).where(eq(schema.shoppingLists.id, plan.listId!)))[0].version + 1, updatedAt: now }).where(eq(schema.shoppingLists.id, plan.listId!));
  });
}

/** Recipe names by id, for messages. */
export async function recipeNames(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const db = await getDb();
  const rows = await db.select({ id: schema.recipes.id, name: schema.recipes.name }).from(schema.recipes).where(inArray(schema.recipes.id, [...new Set(ids)]));
  return Object.fromEntries(rows.map((r) => [r.id, r.name]));
}

export async function recipeDetail(recipeId: string) {
  const db = await getDb();
  const [recipe] = await db.select().from(schema.recipes).where(eq(schema.recipes.id, recipeId));
  if (!recipe) throw new UserError(404, "Recipe not found");
  const ingredients = await db.select({ ing: schema.recipeIngredients, product: schema.canonicalProducts }).from(schema.recipeIngredients).innerJoin(schema.canonicalProducts, eq(schema.canonicalProducts.id, schema.recipeIngredients.canonicalId)).where(eq(schema.recipeIngredients.recipeId, recipeId));
  const lib = RECIPES.find((r) => r.id === recipeId);
  return { recipe: { ...recipe, restLabel: lib?.restLabel ?? null, restMinutes: lib?.restMinutes ?? 0 }, ingredients: ingredients.map((r) => ({ ...r.ing, product: r.product })) };
}
