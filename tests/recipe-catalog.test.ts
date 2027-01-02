import { describe, it, expect } from "vitest";
import { CATALOG_RECIPES } from "@/lib/public-recipes";
import {
  RECIPE_PAGE_SIZE,
  dietFilterHref,
  filterCatalog,
  mealFilterHref,
  paginateCatalog,
  parseCatalogQuery,
} from "@/lib/recipe-catalog";

describe("recipe catalog paging and category filters", () => {
  it("pages the library instead of returning every recipe", () => {
    const page = paginateCatalog(CATALOG_RECIPES, 1);
    expect(page.recipes).toHaveLength(RECIPE_PAGE_SIZE);
    expect(page.total).toBe(CATALOG_RECIPES.length);
    expect(page.pageCount).toBeGreaterThan(1);
  });

  it("sends a breakfast-page Dinners click to the dinner category", () => {
    const query = parseCatalogQuery({}, { meal: "breakfast" });
    expect(mealFilterHref("dinner", query)).toBe("/recipes/meals/dinner");
  });

  it("keeps a diet lock when changing meals from a diet page", () => {
    const query = parseCatalogQuery({}, { diet: "vegetarian" });
    expect(mealFilterHref("dinner", query)).toBe("/recipes/meals/dinner?diet=vegetarian");
  });

  it("opens the matching diet category instead of filtering a meal subset into emptiness", () => {
    const query = parseCatalogQuery({}, { meal: "breakfast" });
    expect(dietFilterHref("vegetarian", query, { meal: "breakfast" })).toBe("/recipes/diets/vegetarian?meal=breakfast");
  });

  it("still finds vegetarian dinners when that combination exists", () => {
    const query = parseCatalogQuery({ meal: "dinner", diet: "vegetarian" });
    const hits = filterCatalog(CATALOG_RECIPES, query);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((r) => r.mealType === "dinner" && r.dietTags.includes("vegetarian"))).toBe(true);
  });
});
