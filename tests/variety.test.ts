import { describe, it, expect } from "vitest";
import { solvePlan, repeatLimit, proteinFamily, varietyPenaltyCents, leftoverNightDay, describePlan, activeMinutes, recipeAllowed, slotMinuteLimit, isWeekendDay, WEEKEND_DINNER_MAX_MINUTES } from "@/lib/planner/solver";
import { applyAiSwaps } from "@/lib/planner/ai";
import type { PlanConstraints } from "@/db/schema";
import { staticCatalog, staticRecipes, demoMarket } from "./helpers";

const catalog = staticCatalog();
const recipes = staticRecipes();
const { deals, stores } = demoMarket("60614");
const base: PlanConstraints = { days: 7, mealsPerDay: 3, householdSize: 4, budgetCents: 12000, dietTags: [], allergens: [], dislikes: [], macroTargets: { calories: 2100, proteinG: 120, carbsG: 230, fatG: 70 }, maxStores: 2, maxPrepMinutes: 45, radiusMiles: 5, zip: "60614" };
const solve = (over: Partial<PlanConstraints> = {}, extra: Partial<Parameters<typeof solvePlan>[0]> = {}) =>
  solvePlan({ constraints: { ...base, ...over }, catalog, recipes, deals, stores, pantry: {}, sponsorships: [], seed: 7, ...extra });

const distinct = (slots: { recipe: { id: string }; mealType: string }[], meal: string) => new Set(slots.filter((s) => s.mealType === meal).map((s) => s.recipe.id)).size;

describe("repeatLimit", () => {
  it("allows each lunch/dinner once when the library covers the week", () => {
    expect(repeatLimit(43, 7, "dinner")).toBe(1);
    expect(repeatLimit(7, 7, "lunch")).toBe(1);
  });
  it("allows just enough repeats when the filtered library is small", () => {
    expect(repeatLimit(4, 7, "lunch")).toBe(2);
    expect(repeatLimit(2, 7, "dinner")).toBe(4);
    expect(repeatLimit(0, 7, "dinner")).toBe(7);
  });
  it("lets breakfasts and snacks appear twice", () => {
    expect(repeatLimit(12, 7, "breakfast")).toBe(2);
    expect(repeatLimit(8, 7, "snack")).toBe(2);
    expect(repeatLimit(2, 7, "breakfast")).toBe(4);
  });
});

describe("proteinFamily", () => {
  it("classifies every recipe into a known family", () => {
    const known = new Set(["seafood", "poultry", "beef", "pork", "lamb", "egg", "dairy", "plant", "other", "none"]);
    for (const r of recipes) expect(known.has(proteinFamily(r, catalog))).toBe(true);
  });
  it("finds poultry and seafood mains in the library", () => {
    const fams = new Set(recipes.filter((r) => r.mealType === "dinner").map((r) => proteinFamily(r, catalog)));
    expect(fams.has("poultry")).toBe(true);
    expect(fams.has("seafood")).toBe(true);
  });
});

describe("planner variety", () => {
  for (const [name, over] of [["default", {}], ["two meals a day", { mealsPerDay: 2 }], ["one person, $50", { householdSize: 1, budgetCents: 5000 }], ["tight budget", { budgetCents: 7000 }], ["30-minute meals", { maxPrepMinutes: 30 }]] as [string, Partial<PlanConstraints>][]) {
    it(`never repeats a lunch or dinner in a week (${name})`, () => {
      for (const seed of [1, 7, 42]) {
        const r = solve(over, { seed });
        expect(distinct(r.slots, "dinner")).toBe(7);
        expect(distinct(r.slots, "lunch")).toBe(7);
      }
    });
  }

  it("never uses a breakfast more than twice", () => {
    const r = solve();
    const counts = new Map<string, number>();
    for (const s of r.slots.filter((x) => x.mealType === "breakfast")) counts.set(s.recipe.id, (counts.get(s.recipe.id) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
  });

  it("only repeats when diet filters leave fewer recipes than days", () => {
    const r = solve({ dietTags: ["vegetarian"] });
    const lunches = r.slots.filter((s) => s.mealType === "lunch");
    const counts = new Map<string, number>();
    for (const s of lunches) counts.set(s.recipe.id, (counts.get(s.recipe.id) ?? 0) + 1);
    // The vegetarian lunch library is smaller than a week, so a lunch may come back once, never more.
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
    expect(counts.size).toBeGreaterThanOrEqual(4);
    expect(distinct(r.slots, "dinner")).toBe(7);
  });

  it("rarely serves the same protein at dinner two nights running", () => {
    const r = solve();
    const dinners = r.slots.filter((s) => s.mealType === "dinner").sort((a, b) => a.dayIndex - b.dayIndex);
    let streaks = 0;
    for (let i = 1; i < dinners.length; i++) {
      const f = proteinFamily(dinners[i].recipe, catalog);
      if (f !== "none" && f !== "other" && f === proteinFamily(dinners[i - 1].recipe, catalog)) streaks++;
    }
    expect(streaks).toBeLessThanOrEqual(1);
  });

  it("rotates away from last week's menu", () => {
    const week1 = solve({}, { seed: 7 });
    const recent = [...new Set(week1.slots.filter((s) => s.mealType === "dinner" || s.mealType === "lunch").map((s) => s.recipe.id))];
    const week2 = solve({}, { seed: 7, recentRecipeIds: recent });
    const back = (meal: string) => week2.slots.filter((s) => s.mealType === meal && recent.includes(s.recipe.id)).length;
    expect(back("dinner")).toBeLessThanOrEqual(1); // 30+ dinners to rotate through
    expect(back("lunch")).toBeLessThanOrEqual(5); // the quick-lunch library is ~12 recipes, so some must return
  });

  it("scores a varied week lower than a repetitive one", () => {
    const r = solve();
    const repetitive = r.slots.map((s) => (s.mealType === "dinner" ? { ...s, recipe: r.slots.find((x) => x.mealType === "dinner")!.recipe } : s));
    expect(varietyPenaltyCents(repetitive, catalog, new Set())).toBeGreaterThan(varietyPenaltyCents(r.slots, catalog, new Set()) + 5000);
  });

  it("alternatives offered for a dinner are never already on the plan", () => {
    const r = solve();
    const onPlan = new Set(r.slots.filter((s) => s.mealType === "dinner").map((s) => s.recipe.id));
    for (const s of r.slots.filter((x) => x.mealType === "dinner")) {
      const alts = r.candidatesBySlot[`${s.dayIndex}:dinner`] ?? [];
      expect(alts.length).toBeGreaterThan(1);
      for (const id of alts) if (id !== s.recipe.id) expect(onPlan.has(id)).toBe(false);
    }
  });
});

describe("AI swaps", () => {
  it("rejects a swap that would duplicate a recipe already on the plan", () => {
    const r = solve();
    const byId = new Map(recipes.map((x) => [x.id, x]));
    const [d0, d1] = r.slots.filter((s) => s.mealType === "dinner");
    const withDup = { ...r, candidatesBySlot: { ...r.candidatesBySlot, [`${d1.dayIndex}:dinner`]: [d1.recipe.id, d0.recipe.id] } };
    const out = applyAiSwaps(withDup, { swaps: [{ dayIndex: d1.dayIndex, mealType: "dinner", recipeId: d0.recipe.id, reason: "test" }], slotNotes: [], tips: [], summary: "" } as never, byId);
    expect(out.applied).toBe(0);
    expect(out.slots.find((s) => s.dayIndex === d1.dayIndex && s.mealType === "dinner")!.recipe.id).toBe(d1.recipe.id);
  });
  it("accepts a swap to a fresh recipe", () => {
    const r = solve();
    const byId = new Map(recipes.map((x) => [x.id, x]));
    const d1 = r.slots.filter((s) => s.mealType === "dinner")[1];
    const fresh = (r.candidatesBySlot[`${d1.dayIndex}:dinner`] ?? []).find((id) => id !== d1.recipe.id)!;
    const out = applyAiSwaps(r, { swaps: [{ dayIndex: d1.dayIndex, mealType: "dinner", recipeId: fresh, reason: "more variety" }], slotNotes: [], tips: [], summary: "" } as never, byId);
    expect(out.applied).toBe(1);
  });
});

describe("leftovers night", () => {
  it("leaves the last dinner unplanned and keeps every other meal", () => {
    const r = solve({ leftoverNight: true });
    expect(leftoverNightDay({ ...base, leftoverNight: true })).toBe(6);
    expect(r.slots.find((s) => s.dayIndex === 6 && s.mealType === "dinner")).toBeUndefined();
    expect(r.slots.filter((s) => s.mealType === "dinner")).toHaveLength(6);
    expect(r.slots.filter((s) => s.mealType === "lunch")).toHaveLength(7);
    expect(r.slots.filter((s) => s.mealType === "breakfast")).toHaveLength(7);
    expect(distinct(r.slots, "dinner")).toBe(6);
  });
  it("buys less food than a full week", () => {
    // Hold calories low so bigger plates don't spend the saved money back.
    const lean = { macroTargets: { calories: 1500, proteinG: 90, carbsG: 170, fatG: 50 } };
    // One seed can land a few cents either way, so compare the average over several.
    const seeds = [1, 7, 42, 99, 123];
    const sum = (over: Partial<PlanConstraints>) => seeds.reduce((t, seed) => t + solve({ ...lean, ...over }, { seed }).weeklyCents, 0);
    expect(sum({ leftoverNight: true })).toBeLessThan(sum({}));
  });
  it("still counts leftovers night toward the day's food when averaging macros", () => {
    const full = solve();
    const off = solve({ leftoverNight: true });
    expect(off.macrosPerPersonPerDay.calories).toBeGreaterThan(full.macrosPerPersonPerDay.calories * 0.9);
  });
  it("is off by default, and needs at least two days", () => {
    expect(leftoverNightDay(base)).toBe(-1);
    expect(leftoverNightDay({ ...base, leftoverNight: true, days: 1 })).toBe(-1);
    expect(solve().slots.filter((s) => s.mealType === "dinner")).toHaveLength(7);
  });
  it("works with one meal a day", () => {
    const r = solve({ leftoverNight: true, mealsPerDay: 1 });
    expect(r.slots).toHaveLength(6);
  });
  it("mentions leftovers night in the plan narrative", () => {
    const c = { ...base, leftoverNight: true };
    const d = describePlan(solve({ leftoverNight: true }), c);
    expect(d.explanation).toMatch(/leftovers night/);
    expect(d.tips.join(" ")).toMatch(/leftovers night/);
  });
});

describe("weekend specials", () => {
  const isSpecial = (r: { dietTags: string[] }) => r.dietTags.includes("special");
  for (const [name, over] of [["4 people, $120", {}], ["2 people, $130", { householdSize: 2, budgetCents: 13000 }], ["4 people, $200", { budgetCents: 20000 }]] as [string, Partial<PlanConstraints>][]) {
    it(`puts a steak, roast or braise on a weekend dinner (${name})`, () => {
      for (const seed of [1, 7, 42]) {
        const r = solve(over, { seed });
        expect(r.slots.some((s) => s.mealType === "dinner" && isWeekendDay(s.dayIndex) && isSpecial(s.recipe)), `seed ${seed}`).toBe(true);
        const tips = describePlan(r, { ...base, ...over }).tips;
        expect(tips.some((t) => /special/.test(t))).toBe(true);
      }
    });
  }
  it("keeps weekday dinners and every lunch inside the household's time limit", () => {
    for (const seed of [1, 7, 42]) {
      for (const s of solve({}, { seed }).slots) {
        const limit = s.mealType === "dinner" && isWeekendDay(s.dayIndex) ? WEEKEND_DINNER_MAX_MINUTES : base.maxPrepMinutes;
        expect(activeMinutes(s.recipe), `${s.dayIndex}:${s.mealType} ${s.recipe.id}`).toBeLessThanOrEqual(limit);
      }
    }
  });
  it("lets the household switch it off: every dinner fits the limit and no special is forced", () => {
    for (const seed of [1, 7, 42]) {
      const r = solve({ weekendSpecials: false }, { seed });
      for (const s of r.slots) expect(activeMinutes(s.recipe), s.recipe.id).toBeLessThanOrEqual(base.maxPrepMinutes);
    }
  });
  it("counts only hands-on time for slow-cooker recipes", () => {
    const pulled = recipes.find((r) => r.id === "slow_cooker_pulled_pork")!;
    expect(activeMinutes(pulled)).toBe(pulled.prepMinutes);
    expect(recipeAllowed(pulled, { ...base, weekendSpecials: false }, catalog, new Set(), 2)).toBe(true);
  });
  it("stretches the time limit only for weekend dinners", () => {
    expect(slotMinuteLimit(base, 0, "dinner")).toBe(WEEKEND_DINNER_MAX_MINUTES);
    expect(slotMinuteLimit(base, 6, "dinner")).toBe(WEEKEND_DINNER_MAX_MINUTES);
    expect(slotMinuteLimit(base, 3, "dinner")).toBe(45);
    expect(slotMinuteLimit(base, 0, "lunch")).toBe(45);
    expect(slotMinuteLimit({ ...base, weekendSpecials: false }, 0, "dinner")).toBe(45);
    const roast = recipes.find((r) => r.id === "prime_rib_roast")!;
    expect(recipeAllowed(roast, base, catalog, new Set(), 0)).toBe(true);
    expect(recipeAllowed(roast, base, catalog, new Set(), 3)).toBe(false);
    expect(recipeAllowed(roast, { ...base, weekendSpecials: false }, catalog, new Set())).toBe(false);
  });
});
