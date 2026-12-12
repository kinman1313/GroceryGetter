import { describe, it, expect } from "vitest";
import { solvePlan, idealPortion, macroPenalty, mealCalorieGoals, planMacrosPerPersonDay, budgetCalorieTip, describePlan, portionLabel, CALORIE_GOAL_SHARE, MAX_PORTION } from "@/lib/planner/solver";
import type { PlanConstraints } from "@/db/schema";
import { staticCatalog, staticRecipes, demoMarket } from "./helpers";

const catalog = staticCatalog();
const recipes = staticRecipes();
const { deals, stores } = demoMarket("60614");
const base: PlanConstraints = { days: 7, mealsPerDay: 3, householdSize: 2, budgetCents: 13000, dietTags: [], allergens: [], dislikes: [], macroTargets: { calories: 2100, proteinG: 116, carbsG: 252, fatG: 70 }, maxStores: 2, maxPrepMinutes: 45, radiusMiles: 5, zip: "60614" };
const solve = (over: Partial<PlanConstraints> = {}, seed = 7) => solvePlan({ constraints: { ...base, ...over }, catalog, recipes, deals, stores, pantry: {}, sponsorships: [], seed });

describe("idealPortion", () => {
  it("never shrinks a recipe and caps the plate", () => {
    expect(idealPortion(900, 500)).toBe(1);
    expect(idealPortion(100, 5000)).toBe(MAX_PORTION);
    expect(idealPortion(0, 500)).toBe(1);
    expect(idealPortion(500, 0)).toBe(1);
  });
  it("rounds to quarter plates, leaning slightly under the goal", () => {
    expect(idealPortion(700, 840)).toBe(1.25); // 1.2x needed
    expect(idealPortion(800, 880)).toBe(1); // 1.1x needed: stays a normal plate
    expect(idealPortion(400, 560)).toBe(1.5); // 1.4x needed
  });
  it("labels portions", () => {
    expect(portionLabel(1)).toBe("1×");
    expect(portionLabel(1.25)).toBe("1¼×");
    expect(portionLabel(1.5)).toBe("1½×");
  });
});

describe("calorie goals", () => {
  it("split the daily target by meal and aim a little under it", () => {
    const g = mealCalorieGoals(3, base.macroTargets);
    const sum = Object.values(g).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(2100 * CALORIE_GOAL_SHARE, 5);
    expect(g.dinner).toBeGreaterThan(g.lunch);
    expect(g.lunch).toBeGreaterThan(g.breakfast);
  });
  it("macroPenalty is zero inside the comfort band and grows outside it", () => {
    const t = { calories: 2000, proteinG: 100, carbsG: 0, fatG: 0 };
    expect(macroPenalty({ ...t, calories: 1800 }, t)).toBe(0); // 10% under: fine
    expect(macroPenalty({ ...t, calories: 2080 }, t)).toBe(0); // 4% over: fine
    expect(macroPenalty({ ...t, calories: 1500 }, t)).toBeGreaterThan(0);
    expect(macroPenalty({ ...t, calories: 2400 }, t)).toBeGreaterThan(0);
    expect(macroPenalty({ ...t, proteinG: 92 }, t)).toBe(0); // within 10% of protein
    expect(macroPenalty({ ...t, proteinG: 70 }, t)).toBeGreaterThan(0);
  });
});

describe("portions in plans", () => {
  it("enlarges plates toward the calorie goal when the budget allows", () => {
    const res = solve();
    const kcal = res.macrosPerPersonPerDay.calories;
    expect(kcal).toBeGreaterThanOrEqual(2100 * 0.85);
    expect(kcal).toBeLessThanOrEqual(2100 * 1.05);
    expect(res.slots.some((s) => s.servings > 2)).toBe(true);
    expect(res.overBudget).toBe(false);
    for (const s of res.slots) {
      const portion = s.servings / 2;
      expect(portion).toBeGreaterThanOrEqual(1);
      expect(portion).toBeLessThanOrEqual(MAX_PORTION);
      if (portion > 1) expect(s.why).toMatch(/portions to reach your calorie goal/);
    }
  });
  it("lands closer to target than one plate per person would", () => {
    // One seed's margin is noise (the recipe library changes it); the property is: on every seed the
    // enlarged plan is closer to the goal than one plate, and on average by a clear margin.
    const goal = base.macroTargets!.calories;
    const gains: number[] = [];
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const res = solve({}, seed);
      const onePlate = planMacrosPerPersonDay(res.slots.map((s) => ({ ...s, servings: 2 })), base);
      expect(Math.abs(goal - res.macrosPerPersonPerDay.calories)).toBeLessThan(Math.abs(goal - onePlate.calories));
      gains.push(res.macrosPerPersonPerDay.calories - onePlate.calories);
    }
    expect(gains.reduce((a, b) => a + b, 0) / gains.length).toBeGreaterThan(150);
    expect(Math.min(...gains)).toBeGreaterThan(100);
  });
  it("never lets bigger plates push a week over budget", () => {
    for (const budgetCents of [8000, 9000, 10000]) {
      const res = solve({ budgetCents });
      const enlarged = res.slots.some((s) => s.servings > 2);
      if (enlarged) expect(res.weeklyCents).toBeLessThanOrEqual(budgetCents);
    }
  });
  it("explains a budget-limited calorie gap with what it would cost to close", () => {
    const tight = { ...base, budgetCents: 8000 };
    const res = solvePlan({ constraints: tight, catalog, recipes, deals, stores, pantry: {}, sponsorships: [], seed: 7 });
    const tip = budgetCalorieTip(res, tight);
    if (res.macrosPerPersonPerDay.calories < 2100 * 0.88) {
      expect(tip).toMatch(/dollars more a week would bring that to roughly \d+/);
      expect(describePlan(res, tight).tips.some((t) => t === tip)).toBe(true);
    } else expect(tip).toBeNull();
    expect(budgetCalorieTip(solve(), base)).toBeNull(); // generous budget: no gap to explain
  });
  it("counts leftovers night as an average dinner, portions included", () => {
    const res = solve({ leftoverNight: true });
    const dinners = res.slots.filter((s) => s.mealType === "dinner");
    expect(dinners.length).toBe(6);
    const m = planMacrosPerPersonDay(res.slots, { ...base, leftoverNight: true });
    const plain = planMacrosPerPersonDay(res.slots, base);
    expect(m.calories).toBeGreaterThan(plain.calories);
  });
  it("regenerating gives different weeks", () => {
    const a = solve({}, 1).slots.filter((s) => s.mealType === "dinner").map((s) => s.recipe.id);
    const b = solve({}, 2).slots.filter((s) => s.mealType === "dinner").map((s) => s.recipe.id);
    expect(a.join()).not.toBe(b.join());
  });
});
