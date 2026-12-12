import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "gg-hardcap-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

const { solvePlan, portionLabel, recipeSafeFor, MIN_HARD_CAP_PORTION } = await import("@/lib/planner/solver");
const { staticCatalog, staticRecipes, demoMarket } = await import("./helpers");

type C = import("@/db/schema").PlanConstraints;
const catalog = staticCatalog();
const recipes = staticRecipes();
const { deals, stores } = demoMarket("60614");
const base: C = { days: 7, mealsPerDay: 3, householdSize: 2, budgetCents: 12000, dietTags: [], allergens: [], dislikes: [], macroTargets: { calories: 2100, proteinG: 116, carbsG: 252, fatG: 70 }, maxStores: 2, maxPrepMinutes: 45, radiusMiles: 5, zip: "60614" };
const solve = (over: Partial<C>, seed: number) => solvePlan({ constraints: { ...base, ...over }, catalog, recipes, deals, stores, pantry: {}, sponsorships: [], seed });
const SEEDS = [1, 2, 3, 4, 5, 6];

describe("hard cap on the amount due at checkout", () => {
  it("is off by default: nothing changes for households that never touch it", () => {
    for (const seed of SEEDS.slice(0, 3)) {
      const a = solve({}, seed);
      const b = solve({ hardCap: false }, seed);
      expect(a.hardCap).toBe(false);
      expect(a.capMet).toBe(true); // nothing was promised
      expect(a.totalCents).toBe(b.totalCents);
      expect(a.slots.map((s) => s.recipe.id)).toEqual(b.slots.map((s) => s.recipe.id));
    }
  });

  it("keeps the register total at or under the cap when it can be done", () => {
    for (const seed of SEEDS) {
      const r = solve({ hardCap: true }, seed);
      expect(r.hardCap).toBe(true);
      expect(r.totalCents, `seed ${seed}`).toBeLessThanOrEqual(base.budgetCents);
      expect(r.capMet).toBe(true);
    }
  });

  it("gets more households under the cap than allowing overages does", () => {
    const tight: Partial<C> = { householdSize: 4, budgetCents: 17500 };
    const under = (hard: boolean) => SEEDS.filter((seed) => solve({ ...tight, hardCap: hard }, seed).totalCents <= 17500).length;
    expect(under(true)).toBe(SEEDS.length);
    expect(under(true)).toBeGreaterThan(under(false));
  });

  it("says so when the cap cannot be met, and never reports it as met", () => {
    for (const seed of SEEDS.slice(0, 3)) {
      const r = solve({ hardCap: true, budgetCents: 3000 }, seed);
      expect(r.totalCents).toBeGreaterThan(3000);
      expect(r.capMet).toBe(false);
      expect(r.overBudget).toBe(true);
    }
  });

  it("trims plates only as a last resort and never below three-quarters", () => {
    const roomy = solve({ hardCap: true, budgetCents: 25000 }, 1);
    expect(roomy.slots.every((s) => s.servings / base.householdSize >= 1 - 1e-9)).toBe(true);
    const squeezed = solve({ hardCap: true, householdSize: 4, budgetCents: 12000 }, 1);
    for (const s of squeezed.slots) expect(s.servings / 4).toBeGreaterThanOrEqual(MIN_HARD_CAP_PORTION - 1e-9);
    for (const s of squeezed.slots.filter((x) => x.servings / 4 < 1 - 1e-9)) expect(s.why).toMatch(/stay under your hard cap/);
  });

  it("never breaks allergen or diet rules to save money", () => {
    const r = solve({ hardCap: true, allergens: ["shellfish"], dietTags: [], budgetCents: 9000 }, 2);
    expect(r.slots.length).toBeGreaterThan(0);
    for (const s of r.slots) expect(recipeSafeFor(s.recipe, ["shellfish"], catalog), s.recipe.id).toBe(true);
  });

  it("labels three-quarter plates cleanly", () => {
    expect(portionLabel(0.75)).toBe("¾×");
    expect(portionLabel(1)).toBe("1×");
    expect(portionLabel(1.25)).toBe("1¼×");
  });
});

describe("hard cap setting is saved with the profile and reaches the planner", () => {
  it("defaults off, saves on, and flows into the plan constraints", async () => {
    const { signup } = await import("@/lib/services/users");
    const { updateProfile } = await import("@/lib/services/profile");
    const { constraintsFromProfile } = await import("@/lib/services/plan");
    const user = await signup({ email: "cap@example.com", password: "correct horse battery 9", name: "Cap Tester", zip: "60614" });
    const { profile: before } = await updateProfile(user.id, {});
    expect(before.hardCap).toBe(false);
    expect(constraintsFromProfile(before).hardCap).toBe(false);
    const { profile } = await updateProfile(user.id, { hardCap: true });
    expect(profile.hardCap).toBe(true);
    expect(constraintsFromProfile(profile).hardCap).toBe(true);
    const { profile: off } = await updateProfile(user.id, { hardCap: false });
    expect(off.hardCap).toBe(false);
  });
});
