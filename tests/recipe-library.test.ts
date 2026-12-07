import { describe, it, expect } from "vitest";
import { RECIPES, deriveRecipeTags, MEAT_TAGS } from "@/data/recipes";
import { CATALOG, CATALOG_BY_ID } from "@/data/catalog";
import { recipeMacros, scaleMacros } from "@/lib/nutrition";
import { recipeAllowed } from "@/lib/planner/solver";
import { staticCatalog, staticRecipes } from "./helpers";

const macrosOf = (r: (typeof RECIPES)[number]) => scaleMacros(recipeMacros(r.ingredients, CATALOG_BY_ID), 1 / r.servings);
const tagsOf = (id: string) => { const r = RECIPES.find((x) => x.id === id)!; return deriveRecipeTags(r, CATALOG_BY_ID, macrosOf(r)); };
const NON_MEAT_PROTEIN = new Set(["seafood", "vegetarian", "pescatarian", "dairy", "egg", "plant", "soy", "nut"]);

describe("recipe library", () => {
  it("has unique ids and only known catalog ingredients", () => {
    const ids = RECIPES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of RECIPES) for (const g of r.ingredients) expect(CATALOG_BY_ID[g.id], `${r.id} → ${g.id}`).toBeDefined();
  });

  it("keeps every recipe's per-serving calories plausible for its meal", () => {
    const range: Record<string, [number, number]> = { breakfast: [150, 700], lunch: [250, 800], dinner: [350, 1100], snack: [80, 500] };
    for (const r of RECIPES) {
      const [lo, hi] = range[r.mealType];
      const kcal = macrosOf(r).calories;
      expect(kcal, `${r.id} ${Math.round(kcal)} kcal`).toBeGreaterThanOrEqual(lo);
      expect(kcal, `${r.id} ${Math.round(kcal)} kcal`).toBeLessThanOrEqual(hi);
    }
  });

  it("tags every meat protein in the catalog, so meat recipes are never labelled vegetarian", () => {
    for (const c of CATALOG.filter((x) => x.tags.includes("protein"))) {
      const ok = c.tags.some((t) => MEAT_TAGS.has(t) || NON_MEAT_PROTEIN.has(t));
      expect(ok, `${c.id} has protein but no meat/seafood/plant tag: ${c.tags.join(",")}`).toBe(true);
    }
    expect(CATALOG_BY_ID.hot_dogs.tags).toContain("beef");
    expect(CATALOG_BY_ID.frozen_burgers.tags).toContain("beef");
    expect(tagsOf("hot_dogs_baked_beans")).not.toContain("vegetarian");
    expect(tagsOf("sloppy_joes")).not.toContain("vegetarian");
    expect(tagsOf("penne_alla_vodka")).toContain("vegetarian");
    expect(tagsOf("pizza_bagels")).toContain("vegetarian"); // pepperoni is optional
  });

  it("offers plenty of American classics, Italian dishes and kid-friendly dinners", () => {
    const dinners = RECIPES.filter((r) => r.mealType === "dinner");
    expect(dinners.filter((r) => r.cuisine === "American").length).toBeGreaterThanOrEqual(30);
    expect(dinners.filter((r) => r.cuisine === "Italian").length).toBeGreaterThanOrEqual(15);
    expect(dinners.filter((r) => r.tags.includes("kid_friendly")).length).toBeGreaterThanOrEqual(30);
    for (const id of ["classic_lasagna", "spaghetti_bolognese", "chicken_piccata", "sloppy_joes", "chicken_noodle_soup", "french_toast"]) expect(RECIPES.some((r) => r.id === id)).toBe(true);
  });

  it("gives a kid-friendly household a real choice of weeknight dinners", () => {
    const c = { days: 7, mealsPerDay: 3, householdSize: 4, budgetCents: 16000, dietTags: ["kid_friendly"], allergens: [], dislikes: [], maxStores: 2, maxPrepMinutes: 45, radiusMiles: 5, zip: "60614", macroTargets: null } as never;
    const catalog = staticCatalog();
    const eligible = staticRecipes().filter((r) => r.mealType === "dinner" && recipeAllowed(r, c, catalog, new Set(), 2));
    expect(eligible.length).toBeGreaterThanOrEqual(25);
  });

  it("has a deep lunch and dinner bench, with steaks, roasts and braises for the weekend", () => {
    const by = (m: string) => RECIPES.filter((r) => r.mealType === m);
    expect(by("lunch").length).toBeGreaterThanOrEqual(50);
    expect(by("dinner").length).toBeGreaterThanOrEqual(110);
    const specials = by("dinner").filter((r) => r.tags.includes("special"));
    expect(specials.length).toBeGreaterThanOrEqual(25);
    for (const id of ["ribeye_garlic_butter", "filet_mushroom_sauce", "prime_rib_roast", "classic_roast_beef", "roast_leg_of_lamb", "braised_short_ribs", "beef_bourguignon", "surf_and_turf"]) expect(specials.some((r) => r.id === id), id).toBe(true);
    // A good share of the specials fit a weeknight too (pan steaks, chops); the rest wait for the weekend.
    expect(specials.filter((r) => r.prepMinutes + r.cookMinutes <= 45).length).toBeGreaterThanOrEqual(8);
  });

  it("treats lamb as red meat, never vegetarian", () => {
    expect(CATALOG_BY_ID.lamb.tags).toEqual(expect.arrayContaining(["protein", "red_meat"]));
    for (const id of ["roast_leg_of_lamb", "lamb_chops_rosemary", "lamb_kofta_rice", "lamb_shepherds_pie"]) {
      expect(tagsOf(id)).not.toContain("vegetarian");
      expect(tagsOf(id)).not.toContain("pescatarian");
    }
  });
});
