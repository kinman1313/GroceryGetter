import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { MealPlan, MealPlanSlot, PlanConstraints, Profile, Recipe } from "@/db/schema";
import { newId } from "@/lib/ids";
import { generateMealPlan, loadCatalog, loadRecipes, loadActiveDeals, loadPantry, loadSponsorships, loadStoresForZip, buildShoppingList, listTotals } from "@/lib/planner";
import { bestDealsByChain, buildPriceIndex } from "@/lib/planner/pricing";
import { evaluateRecipe, recipeAllowed, mealTypesFor, proteinFamily, idealPortion, mealCalorieGoals, portionLabel, planMacrosPerPersonDay } from "@/lib/planner/solver";
import { roundMacros } from "@/lib/nutrition";
import type { PlanRecipe, PlannedSlot } from "@/lib/planner/types";
import { UserError } from "./users";
import { track } from "./events";

export function constraintsFromProfile(p: Profile): PlanConstraints {
  if (!p.zip) throw new UserError(400, "Set your ZIP code first");
  return {
    days: 7, mealsPerDay: p.mealsPerDay, householdSize: p.householdSize, budgetCents: p.weeklyBudgetCents, dietTags: p.dietTags, allergens: p.allergens, dislikes: p.dislikes,
    macroTargets: p.macroTargets ?? null, maxStores: p.maxStores, maxPrepMinutes: p.maxPrepMinutes, radiusMiles: p.radiusMiles, zip: p.zip,
    leftoverNight: p.leftoverNight, weekendSpecials: p.weekendSpecials,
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
  const constraints = { ...constraintsFromProfile(opts.profile), ...(opts.overrides ?? {}) };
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

/** Swap one meal for the next-best alternative and rebuild the list (keeping check-offs). */
export async function swapSlot(householdId: string, userId: string, slotId: string, preferRecipeId?: string | null) {
  const db = await getDb();
  const [row] = await db.select({ slot: schema.mealPlanSlots, plan: schema.mealPlans }).from(schema.mealPlanSlots).innerJoin(schema.mealPlans, eq(schema.mealPlans.id, schema.mealPlanSlots.planId)).where(eq(schema.mealPlanSlots.id, slotId));
  if (!row || row.plan.householdId !== householdId) throw new UserError(404, "Meal not found");
  const { plan } = row;
  const c = plan.constraints;
  const view = await planView(plan);
  const [catalog, recipes, sponsorships, stores] = await Promise.all([loadCatalog(), loadRecipes(), loadSponsorships(), loadStoresForZip(c.zip, c.radiusMiles)]);
  const planStores = stores.filter((s) => plan.summary.storeIds.includes(s.id));
  const deals = await loadActiveDeals(c.zip, planStores.map((s) => s.chainSlug));
  const pantry = await loadPantry(householdId, catalog);
  const prices = buildPriceIndex(catalog, planStores.length ? planStores : stores.slice(0, 1), bestDealsByChain(deals, sponsorships), sponsorships);
  const recipesById = new Map(recipes.map((r) => [r.id, r]));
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
  const swapScore = (e: (typeof evals)[number]) => e.dealShare * 0.9 - e.costCentsPerServing / Math.max(50, budgetPerServing) - (neighbourFamilies.has(proteinFamily(e.recipe, catalog)) ? 0.3 : 0);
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
  await rebuildListFromPlan(plan.id, householdId, userId, { catalog, recipes: recipesById, prices, pantry, planStores: planStores.length ? planStores : stores.slice(0, 1) });
  await track(userId, "plan.swapped", { planId: plan.id, from: row.slot.recipeId, to: pick.recipe.id });
  return planById(householdId, plan.id);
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

export async function recipeDetail(recipeId: string) {
  const db = await getDb();
  const [recipe] = await db.select().from(schema.recipes).where(eq(schema.recipes.id, recipeId));
  if (!recipe) throw new UserError(404, "Recipe not found");
  const ingredients = await db.select({ ing: schema.recipeIngredients, product: schema.canonicalProducts }).from(schema.recipeIngredients).innerJoin(schema.canonicalProducts, eq(schema.canonicalProducts.id, schema.recipeIngredients.canonicalId)).where(eq(schema.recipeIngredients.recipeId, recipeId));
  return { recipe, ingredients: ingredients.map((r) => ({ ...r.ing, product: r.product })) };
}
