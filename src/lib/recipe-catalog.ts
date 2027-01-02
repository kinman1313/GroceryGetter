import type { CookingStyleId } from "@/lib/planner/cooking-prefs";
import { COOKING_STYLE_IDS } from "@/lib/planner/cooking-prefs";
import { DIET_CATEGORIES, MEAL_CATEGORIES } from "@/lib/site";

/** Catalog cards omit ingredients and steps so a page of results stays small. */
export type CatalogRecipe = {
  id: string;
  name: string;
  emoji: string;
  description: string;
  cuisine: string;
  mealType: "breakfast" | "lunch" | "dinner" | "snack";
  servings: number;
  prepMinutes: number;
  cookMinutes: number;
  restMinutes: number;
  restLabel: string | null;
  totalMinutes: number;
  timeLabel: string;
  dietTags: string[];
  styles: CookingStyleId[];
  complexity: 1 | 2 | 3 | 4;
  macrosPerServing: { calories: number; proteinG: number; carbsG: number; fatG: number };
  ingredientNames: string[];
};

export const RECIPE_PAGE_SIZE = 24;

export const MEAL_FILTERS = [
  { id: "all", label: "All Meals" },
  { id: "dinner", label: "Dinners" },
  { id: "lunch", label: "Lunches" },
  { id: "breakfast", label: "Breakfasts" },
  { id: "snack", label: "Snacks" },
] as const;

export const DIET_FILTERS = [
  { id: "high_protein", label: "High Protein" },
  { id: "quick", label: "30 Min or Less" },
  { id: "vegetarian", label: "Vegetarian" },
  { id: "vegan", label: "Vegan" },
  { id: "gluten_free", label: "Gluten-Free" },
  { id: "dairy_free", label: "Dairy-Free" },
] as const;

export type MealFilter = (typeof MEAL_FILTERS)[number]["id"];
export type DietFilter = (typeof DIET_FILTERS)[number]["id"];

export type CatalogQuery = {
  q: string;
  meal: MealFilter;
  style: CookingStyleId | "all";
  diet: string | null;
  foolproof: boolean;
  page: number;
};

export type CatalogLock = {
  meal?: Exclude<MealFilter, "all">;
  diet?: string;
};

const MEAL_IDS = new Set<string>(MEAL_FILTERS.map((m) => m.id));
const DIET_IDS = new Set<string>([...DIET_FILTERS.map((d) => d.id), ...DIET_CATEGORIES.map((d) => d.tag)]);
const STYLE_IDS = new Set<string>(COOKING_STYLE_IDS);

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export function parseCatalogQuery(
  searchParams: Record<string, string | string[] | undefined> | URLSearchParams,
  lock: CatalogLock = {},
): CatalogQuery {
  const get = (key: string) =>
    searchParams instanceof URLSearchParams ? (searchParams.get(key) ?? "") : first(searchParams[key]);

  const mealRaw = get("meal");
  const styleRaw = get("style");
  const dietRaw = get("diet");
  const pageRaw = Number.parseInt(get("page") || "1", 10);

  return {
    q: get("q").trim(),
    meal: lock.meal ?? (MEAL_IDS.has(mealRaw) ? (mealRaw as MealFilter) : "all"),
    style: STYLE_IDS.has(styleRaw) ? (styleRaw as CookingStyleId) : "all",
    diet: lock.diet ?? (DIET_IDS.has(dietRaw) ? dietRaw : null),
    foolproof: get("foolproof") === "1",
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
  };
}

export function filterCatalog(recipes: CatalogRecipe[], query: CatalogQuery): CatalogRecipe[] {
  const q = query.q.toLowerCase();
  return recipes.filter((r) => {
    if (query.meal !== "all" && r.mealType !== query.meal) return false;
    if (query.style !== "all" && !r.styles.includes(query.style)) return false;
    if (query.diet && !r.dietTags.includes(query.diet)) return false;
    if (query.foolproof && r.complexity > 1) return false;
    if (q) {
      const hay = `${r.name} ${r.description} ${r.cuisine} ${r.ingredientNames.join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function paginateCatalog(recipes: CatalogRecipe[], page: number, pageSize = RECIPE_PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(recipes.length / pageSize));
  const safePage = Math.min(Math.max(1, page), pageCount);
  return {
    page: safePage,
    pageCount,
    total: recipes.length,
    recipes: recipes.slice((safePage - 1) * pageSize, safePage * pageSize),
  };
}

export function catalogHref(pathname: string, query: Partial<CatalogQuery>, lock: CatalogLock = {}): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (!lock.meal && query.meal && query.meal !== "all") params.set("meal", query.meal);
  if (query.style && query.style !== "all") params.set("style", query.style);
  if (!lock.diet && query.diet) params.set("diet", query.diet);
  if (query.foolproof) params.set("foolproof", "1");
  if (query.page && query.page > 1) params.set("page", String(query.page));
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function mealCategoryPath(meal: MealFilter): string {
  if (meal === "all") return "/recipes";
  const cat = MEAL_CATEGORIES.find((c) => c.mealType === meal);
  return cat ? `/recipes/meals/${cat.slug}` : "/recipes";
}

export function dietCategoryPath(diet: string): string | null {
  const cat = DIET_CATEGORIES.find((c) => c.tag === diet);
  return cat ? `/recipes/diets/${cat.slug}` : null;
}

/** Meal chips always leave the current subset and open the matching category (or all recipes). */
export function mealFilterHref(meal: MealFilter, query: CatalogQuery): string {
  const path = mealCategoryPath(meal);
  return catalogHref(path, { ...query, meal, page: 1 }, meal === "all" ? {} : { meal });
}

/**
 * Diet chips open the matching diet category when one exists, otherwise they filter the current page.
 * Clicking the active diet returns to all recipes, or to the locked meal category.
 */
export function dietFilterHref(diet: string, query: CatalogQuery, lock: CatalogLock = {}): string {
  if (query.diet === diet) {
    return catalogHref(lock.meal ? mealCategoryPath(lock.meal) : "/recipes", { ...query, diet: null, page: 1 }, lock.meal ? { meal: lock.meal } : {});
  }
  const category = dietCategoryPath(diet);
  if (category) return catalogHref(category, { ...query, diet, page: 1 }, { diet });
  return catalogHref(lock.meal ? mealCategoryPath(lock.meal) : "/recipes", { ...query, diet, page: 1 }, lock.meal ? { meal: lock.meal } : {});
}
