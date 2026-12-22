import { describe, it, expect, afterEach } from "vitest";
import { RECIPES, deriveRecipeTags } from "@/data/recipes";
import { CATALOG, CATALOG_BY_ID } from "@/data/catalog";
import { ALLERGEN_IDS, ALLERGEN_FREE_TAG, dealUnsafeFor, mergeAllergens, productHasAllergen, recipeAllergens, textMentionsAllergen, type AllergenId } from "@/data/allergens";
import { solvePlan, recipeAllowed, recipeSafeFor, safeDeals } from "@/lib/planner/solver";
import { applyAiSwaps } from "@/lib/planner/ai";
import type { PlanConstraints } from "@/db/schema";
import type { PlanDeal, PlanRecipe } from "@/lib/planner/types";
import { env } from "@/lib/env";
import { staticCatalog, staticRecipes, demoMarket } from "./helpers";

const catalog = staticCatalog();
const recipes = staticRecipes();
const byId = new Map(recipes.map((r) => [r.id, r]));
const { deals, stores } = demoMarket("60614");
const base: PlanConstraints = { days: 7, mealsPerDay: 3, householdSize: 2, budgetCents: 14000, dietTags: [], allergens: [], dislikes: [], macroTargets: null, maxStores: 2, maxPrepMinutes: 45, radiusMiles: 5, zip: "60614" };
const plan = (over: Partial<PlanConstraints>, extra: Partial<Parameters<typeof solvePlan>[0]> = {}) =>
  solvePlan({ constraints: { ...base, ...over }, catalog, recipes, deals, stores, pantry: {}, sponsorships: [], seed: 11, ...extra });

/** Independent check: does this recipe contain the allergen, by any ingredient (optional too) or a note? */
const contains = (r: PlanRecipe, a: AllergenId) => recipeAllergens({ name: r.name, description: r.description, ingredients: r.ingredients.map((i) => ({ id: i.canonicalId, optional: i.optional, note: i.note })) }, catalog).has(a);
const FISH_IDS = new Set(CATALOG.filter((c) => c.tags.includes("seafood")).map((c) => c.id));

describe("recipe allergen tags", () => {
  it("every recipe with a seafood ingredient, required or optional, is not fish-free", () => {
    for (const r of RECIPES) {
      const tags = deriveRecipeTags(r, CATALOG_BY_ID);
      if (r.ingredients.some((i) => FISH_IDS.has(i.id))) expect(tags, r.id).not.toContain("fish_free");
    }
  });

  it("catches fish hidden in Worcestershire and Caesar dressing", () => {
    for (const id of ["chicken_caesar_salad", "sloppy_joes", "salisbury_steak", "french_dip", "beef_stroganoff"]) {
      const r = RECIPES.find((x) => x.id === id)!;
      expect(r, id).toBeTruthy();
      expect(deriveRecipeTags(r, CATALOG_BY_ID), id).not.toContain("fish_free");
    }
  });

  it("catches egg in mayo, and soy in soy sauce", () => {
    expect(deriveRecipeTags(RECIPES.find((x) => x.id === "tuna_melts")!, CATALOG_BY_ID)).not.toContain("egg_free");
    for (const r of RECIPES.filter((x) => x.ingredients.some((i) => i.id === "soy_sauce"))) expect(deriveRecipeTags(r, CATALOG_BY_ID), r.id).not.toContain("soy_free");
  });

  it("an allergen-free tag always agrees with a full ingredient check", () => {
    for (const r of recipes) for (const a of ALLERGEN_IDS) if (r.dietTags.includes(ALLERGEN_FREE_TAG[a])) expect(contains(r, a), `${r.id} ${a}`).toBe(false);
  });

  it("plant milk counts as nuts and soy; whey protein as dairy", () => {
    expect(productHasAllergen(CATALOG_BY_ID.almond_milk, "nuts")).toBe(true);
    expect(productHasAllergen(CATALOG_BY_ID.almond_milk, "soy")).toBe(true);
    expect(productHasAllergen(CATALOG_BY_ID.protein_powder, "dairy")).toBe(true);
    expect(productHasAllergen(CATALOG_BY_ID.soy_sauce, "soy")).toBe(true);
  });

  it("leaves enough safe lunches and dinners for every single allergen (small breakfast pools borrow lunches)", () => {
    for (const a of ALLERGEN_IDS) for (const m of ["lunch", "dinner"]) expect(recipes.filter((r) => r.mealType === m && r.dietTags.includes(ALLERGEN_FREE_TAG[a])).length, `${a} ${m}`).toBeGreaterThanOrEqual(5);
  });
});

describe("allergen words in ad names and notes", () => {
  it.each([
    ["Thai Kitchen Fish Sauce 6.76 oz", "fish", true],
    ["Lee Kum Kee Oyster Sauce", "fish", true],
    ["Ken's Caesar Dressing", "fish", true],
    ["Lea & Perrins Worcestershire Sauce", "fish", true],
    ["Progresso Clam Chowder", "fish", true],
    ["Wild Planet Sardines", "fish", true],
    ["Cape Cod Kettle Chips", "fish", false],
    ["Swedish Fish Candy", "fish", false],
    ["Pepperidge Farm Goldfish Crackers", "fish", false],
    ["Kikkoman Soy Sauce", "fish", false],
    ["Silk Almond Milk", "nuts", true],
    ["Butternut Squash", "nuts", false],
    ["Ground Nutmeg", "nuts", false],
    ["Coconut Milk Can", "nuts", false],
    ["Hellmann's Real Mayonnaise", "egg", true],
    ["Eggplant", "egg", false],
    ["Jif Peanut Butter", "dairy", false],
    ["Land O Lakes Butter", "dairy", true],
    ["Spaghetti Squash", "gluten", false],
    ["Barilla Spaghetti", "gluten", true],
  ] as const)("%s → %s: %s", (name, a, want) => {
    expect(textMentionsAllergen(name, a)).toBe(want);
  });

  it("safeDeals drops ad items that name an allergen, and keeps everything when there is none", () => {
    const fishSauce: PlanDeal = { ...deals.find((d) => d.canonicalId === "soy_sauce")!, id: "x-fish-sauce", rawName: "Red Boat Fish Sauce" };
    expect(safeDeals([fishSauce], ["fish"])).toHaveLength(0);
    expect(safeDeals([fishSauce], [])).toHaveLength(1);
    expect(dealUnsafeFor("Red Boat Fish Sauce", ["nuts"])).toBe(false);
  });

  it("mergeAllergens unions and drops unknown ids", () => {
    expect(mergeAllergens(["fish"], ["nuts", "fish"], null, ["shellfish-typo"])).toEqual(["fish", "nuts"]);
  });
});

describe("planner never serves an allergen", () => {
  const variants: Partial<PlanConstraints>[] = [
    { mealsPerDay: 1 }, { mealsPerDay: 4 }, { weekendSpecials: true, maxPrepMinutes: 20 }, { weekendSpecials: false, leftoverNight: true },
    { budgetCents: 5000 }, { budgetCents: 30000, householdSize: 5, maxStores: 1 }, { dietTags: ["pescatarian"] }, { dietTags: ["high_protein"] },
  ];

for (const a of ALLERGEN_IDS) {
    it(`${a}: no planned meal, alternative or list item contains it`, () => {
      for (const v of variants) {
        if (a === "fish" && v.dietTags?.includes("pescatarian")) continue; // checked below
        for (const seed of a === "fish" ? [1, 7, 42] : [7]) {
          const res = plan({ ...v, allergens: [a] }, { seed });
          for (const s of res.slots) expect(contains(s.recipe, a), `${a} ${JSON.stringify(v)} seed ${seed}: ${s.recipe.id}`).toBe(false);
          for (const ids of Object.values(res.candidatesBySlot)) for (const id of ids) expect(contains(byId.get(id)!, a), `alt ${id}`).toBe(false);
          for (const l of res.list) {
            expect(productHasAllergen(catalog[l.canonicalId], a), `list ${l.canonicalId}`).toBe(false);
            if (l.dealId) expect(dealUnsafeFor(deals.find((d) => d.id === l.dealId)?.rawName, [a]), `deal ${l.label}`).toBe(false);
          }
        }
      }
    }, 60_000);
  }

  it("pescatarian + fish allergy still plans a week with no fish", () => {
    const res = plan({ dietTags: ["pescatarian"], allergens: ["fish"] });
    expect(res.slots.length).toBe(21);
    for (const s of res.slots) expect(contains(s.recipe, "fish"), s.recipe.id).toBe(false);
  });

  it("without the allergy, fish meals are still possible (the filter is what removes them)", () => {
    const seen = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) for (const s of plan({ dietTags: ["pescatarian"] }, { seed }).slots) if (contains(s.recipe, "fish")) seen.add(s.recipe.id);
    expect(seen.size).toBeGreaterThan(0);
  });

  it("a pinned fish meal is dropped once fish is an allergy", () => {
    const res = plan({ allergens: ["fish"] }, { pinned: [{ dayIndex: 1, mealType: "dinner", recipeId: "fish_and_chips" }, { dayIndex: 0, mealType: "lunch", recipeId: "tuna_melts" }] });
    expect(res.slots.map((s) => s.recipe.id)).not.toContain("fish_and_chips");
    expect(res.slots.map((s) => s.recipe.id)).not.toContain("tuna_melts");
  });

  it("a mistagged recipe (stale database row) is still rejected by the ingredient check", () => {
    const stale = { ...byId.get("baked_cod_potatoes")!, dietTags: [...byId.get("baked_cod_potatoes")!.dietTags, "fish_free"] };
    expect(recipeSafeFor(stale, ["fish"], catalog)).toBe(false);
    expect(recipeAllowed(stale, { ...base, allergens: ["fish"] }, catalog, new Set())).toBe(false);
    const res = plan({ allergens: ["fish"], dietTags: ["pescatarian"] }, { recipes: recipes.map((r) => (r.id === stale.id ? stale : r)) });
    expect(res.slots.map((s) => s.recipe.id)).not.toContain(stale.id);
  });

  it("a recipe whose ingredient is missing from the catalog is not treated as safe", () => {
    const r = { ...byId.get("veggie_scramble")!, ingredients: [...byId.get("veggie_scramble")!.ingredients, { canonicalId: "mystery_sauce", qty: 1, optional: true, note: null }] };
    expect(recipeSafeFor(r, ["fish"], catalog)).toBe(false);
    expect(recipeSafeFor(r, [], catalog)).toBe(true);
  });

  it("a cheap fish-sauce ad matched to soy sauce is never bought for a fish-allergic household", () => {
    const sauce = deals.find((d) => d.canonicalId === "soy_sauce") ?? { ...deals[0], canonicalId: "soy_sauce" };
    const bait: PlanDeal = { ...sauce, id: "bait-fish-sauce", rawName: "Three Crabs Fish Sauce", pricePerUnitMicros: 1, discountPct: 0.9, priceCents: 1 };
    const res = plan({ allergens: ["fish"] }, { deals: [...deals, bait] });
    expect(res.list.some((l) => l.dealId === bait.id)).toBe(false);
  });

  it("the AI chef's swaps are re-checked: a fish swap is refused even if it sneaks into the candidates", () => {
    const res = plan({ allergens: ["fish"] });
    const slot = res.slots.find((s) => s.mealType === "dinner")!;
    const key = `${slot.dayIndex}:${slot.mealType}`;
    const forged = { ...res, candidatesBySlot: { ...res.candidatesBySlot, [key]: [...res.candidatesBySlot[key], "fish_and_chips"] } };
    const c = { ...base, allergens: ["fish"] };
    const { slots, applied } = applyAiSwaps(forged, { explanation: "", tips: ["a", "b"], swaps: [{ dayIndex: slot.dayIndex, mealType: slot.mealType, recipeId: "fish_and_chips", reason: "cheap cod" }], slotNotes: [] }, byId, (r, d) => recipeAllowed(r, c, catalog, new Set(), d));
    expect(applied).toBe(0);
    expect(slots.map((s) => s.recipe.id)).not.toContain("fish_and_chips");
  });
});

describe("demo data switch", () => {
  const saved = { VERCEL_ENV: process.env.VERCEL_ENV, ALLOW_DEMO_DEALS: process.env.ALLOW_DEMO_DEALS, DATABASE_URL: process.env.DATABASE_URL, DEAL_SOURCE_MODE: process.env.DEAL_SOURCE_MODE };
  afterEach(() => { for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });

  it("is off on Vercel production, even when ALLOW_DEMO_DEALS=1 or DEAL_SOURCE_MODE=demo", () => {
    process.env.VERCEL_ENV = "production";
    process.env.ALLOW_DEMO_DEALS = "1";
    process.env.DEAL_SOURCE_MODE = "demo";
    expect(env.demoDealsAllowed).toBe(false);
    expect(env.dealSourceMode).toBe("live");
  });

  it("is off against a remote (Turso) database, on for a local file, and ALLOW_DEMO_DEALS overrides off Vercel", () => {
    delete process.env.VERCEL_ENV;
    delete process.env.ALLOW_DEMO_DEALS;
    process.env.DATABASE_URL = "libsql://grocerygetter-prod.turso.io";
    expect(env.demoDealsAllowed).toBe(false);
    process.env.DATABASE_URL = "file:./data/test.db";
    expect(env.demoDealsAllowed).toBe(true);
    process.env.ALLOW_DEMO_DEALS = "0";
    expect(env.demoDealsAllowed).toBe(false);
    expect(env.dealSourceMode).toBe("live");
  });
});
