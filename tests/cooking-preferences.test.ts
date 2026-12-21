import { describe, it, expect } from "vitest";
import { solvePlan } from "@/lib/planner/solver";
import { cookingPrefPlanCents, cookingPrefSlotBonus, matchesCookingStyle, recipeComplexity, recipeStyles } from "@/lib/planner/cooking-prefs";
import type { PlanDeal, PlanInput, PlanStore } from "@/lib/planner/types";
import type { PlanConstraints } from "@/db/schema";
import { signup, deleteAccount } from "@/lib/services/users";
import { updateProfile } from "@/lib/services/profile";
import { constraintsFromProfile } from "@/lib/services/plan";
import { staticCatalog, staticRecipes } from "./helpers";

const catalog = staticCatalog();
const recipes = staticRecipes();

const STORE: PlanStore = {
  id: "st_pref",
  chainSlug: "kroger",
  chainName: "Kroger",
  name: "Kroger #101",
  distanceMiles: 1.5,
  loyaltyProgram: "Kroger Plus",
  locationPrecision: "exact",
  source: "flipp",
};

function makeDeal(canonicalId: string, discountPct: number): PlanDeal {
  const item = catalog[canonicalId];
  const pricePerUnitMicros = Math.round(item.baselinePricePerUnitMicros * (1 - discountPct));
  const priceCents = Math.max(50, Math.round((pricePerUnitMicros / 1e6) * item.typicalPackageQty * 100));
  return {
    id: `deal_${canonicalId}`,
    source: "flipp",
    chainSlug: STORE.chainSlug,
    chainName: STORE.chainName,
    canonicalId,
    rawName: item.name,
    dealType: "regular",
    priceCents,
    packageQty: item.typicalPackageQty,
    packageUnit: item.baseUnit,
    pricePerUnitMicros,
    discountPct,
    qtyRequired: 1,
    conditions: { loyaltyRequired: false, digitalCouponRequired: false, limit: null, minQty: null, memberOnly: false, notes: [] },
    matchConfidence: 0.95,
    imageUrl: null,
    status: "active",
  };
}

function baseConstraints(overrides: Partial<PlanConstraints> = {}): PlanConstraints {
  return {
    days: 7,
    mealsPerDay: 2,
    householdSize: 2,
    budgetCents: 13000,
    dietTags: [],
    allergens: [],
    dislikes: [],
    macroTargets: { calories: 2000, proteinG: 120, carbsG: 200, fatG: 70 },
    maxStores: 1,
    maxPrepMinutes: 60,
    radiusMiles: 5,
    zip: "60614",
    weekendSpecials: true,
    ...overrides,
  };
}

function runWithSameDeals(overrides: Partial<PlanConstraints>) {
  // Same promoted staples (ground beef, chicken thighs, potatoes, cheddar, salsa, tortillas, rice, broccoli)
  const promoted = ["ground_beef", "chicken_thighs", "potatoes", "cheddar", "tortillas", "salsa", "rice", "broccoli", "canned_beans", "pasta"];
  const deals = promoted.filter((id) => catalog[id]).map((id) => makeDeal(id, 0.35));
  const input: PlanInput = {
    constraints: baseConstraints(overrides),
    catalog,
    recipes,
    deals,
    stores: [STORE],
    pantry: {},
    sponsorships: [],
    seed: 101,
  };
  return solvePlan(input);
}

describe("cooking preferences engine", () => {
  it("adds zero score delta when preferences are at defaults", () => {
    const sample = recipes.slice(0, 15);
    const defaults: PlanConstraints = baseConstraints({ cuisinePrefs: [], cookingSkill: "everyday", adventurousness: "mix" });
    for (const r of sample) {
      expect(cookingPrefSlotBonus(r, r.mealType, defaults)).toBe(0);
    }
    expect(cookingPrefPlanCents(sample.map((recipe) => ({ mealType: recipe.mealType, recipe })), defaults)).toBe(0);
  });

  it("classifies recipes across cooking styles and complexity tiers", () => {
    const styleCounts = new Map<string, number>();
    const tierCounts = new Map<number, number>();
    for (const r of recipes) {
      for (const s of recipeStyles(r)) styleCounts.set(s, (styleCounts.get(s) ?? 0) + 1);
      const t = recipeComplexity(r);
      tierCounts.set(t, (tierCounts.get(t) ?? 0) + 1);
    }
    expect(styleCounts.get("american_classic") ?? 0).toBeGreaterThan(20);
    expect(styleCounts.get("tex_mex") ?? 0).toBeGreaterThan(10);
    expect(styleCounts.get("italian") ?? 0).toBeGreaterThan(15);
    expect(styleCounts.get("asian") ?? 0).toBeGreaterThan(10);
    expect(tierCounts.get(1) ?? 0).toBeGreaterThan(20);
    expect(tierCounts.get(2) ?? 0).toBeGreaterThan(20);
  });

  it("turns the exact same weekly deals into different menus for Classic American vs Tex-Mex households", () => {
    const american = runWithSameDeals({ cuisinePrefs: ["american_classic"], adventurousness: "stick" });
    const texMex = runWithSameDeals({ cuisinePrefs: ["tex_mex"], adventurousness: "stick" });

    const amDinners = american.slots.filter((s) => s.mealType === "dinner");
    const tmDinners = texMex.slots.filter((s) => s.mealType === "dinner");

    const amMatchCount = amDinners.filter((s) => matchesCookingStyle(s.recipe, ["american_classic"])).length;
    const tmMatchCount = tmDinners.filter((s) => matchesCookingStyle(s.recipe, ["tex_mex"])).length;

    expect(amMatchCount).toBeGreaterThanOrEqual(5);
    expect(tmMatchCount).toBeGreaterThanOrEqual(5);
    expect(amDinners.map((s) => s.recipe.id)).not.toEqual(tmDinners.map((s) => s.recipe.id));
  });

  it("keeps complexity lower for Keep It Foolproof than Bring On the Challenge", () => {
    const foolproof = runWithSameDeals({ cookingSkill: "foolproof", cuisinePrefs: [] });
    const challenge = runWithSameDeals({ cookingSkill: "challenge", cuisinePrefs: [] });

    const avgTier = (slots: typeof foolproof.slots) => {
      const dinners = slots.filter((s) => s.mealType === "dinner");
      return dinners.reduce((sum, s) => sum + recipeComplexity(s.recipe), 0) / Math.max(1, dinners.length);
    };

    expect(avgTier(foolproof.slots)).toBeLessThan(avgTier(challenge.slots));
  });

  it("never breaks allergen or hard cap constraints to satisfy cooking preferences", () => {
    const res = runWithSameDeals({
      cuisinePrefs: ["italian"],
      adventurousness: "stick",
      allergens: ["dairy"],
      hardCap: true,
      budgetCents: 9500,
    });
    for (const s of res.slots) {
      expect(s.recipe.dietTags).toContain("dairy_free");
    }
    expect(res.capMet).toBe(true);
    expect(res.totalCents).toBeLessThanOrEqual(9500);
  });

  it("persists cooking preferences on the user profile and flows them into plan constraints", async () => {
    const email = `cookpref-${Date.now()}@example.com`;
    const user = await signup({ email, password: "strongpassword123", name: "Cook Prefs", zip: "60614" });
    try {
      const { profile } = await updateProfile(user.id, {
        cuisinePrefs: ["american_classic", "southern"],
        cookingSkill: "foolproof",
        adventurousness: "stick",
      });
      expect(profile.cuisinePrefs).toEqual(["american_classic", "southern"]);
      expect(profile.cookingSkill).toBe("foolproof");
      expect(profile.adventurousness).toBe("stick");

      const c = constraintsFromProfile(profile);
      expect(c.cuisinePrefs).toEqual(["american_classic", "southern"]);
      expect(c.cookingSkill).toBe("foolproof");
      expect(c.adventurousness).toBe("stick");
    } finally {
      await deleteAccount(user.id);
    }
  });
});