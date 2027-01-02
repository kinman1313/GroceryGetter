import { CATALOG_BY_ID, type CatalogItem } from "@/data/catalog";
import { RECIPES, deriveRecipeTags, type RecipeSpec } from "@/data/recipes";
import { recipeMacros, roundMacros, scaleMacros } from "@/lib/nutrition";
import { recipeComplexity, recipeStyles, type CookingStyleId } from "@/lib/planner/cooking-prefs";
import { fmtRecipeQty, recipeTimeLabel } from "@/lib/recipe-display";
import type { MacroTargets } from "@/db/schema";

export type PublicIngredient = {
  id: string;
  name: string;
  qty: number;
  baseUnit: CatalogItem["baseUnit"];
  formattedQty: string;
  optional: boolean;
  note: string | null;
};

export type PublicRecipe = {
  id: string;
  name: string;
  emoji: string;
  description: string;
  cuisine: string;
  mealType: RecipeSpec["mealType"];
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
  macrosPerServing: MacroTargets;
  ingredients: PublicIngredient[];
  instructions: string[];
};

const HIDDEN_TAGS = new Set(["poultry", "beef", "pork", "fish", "red_meat", "dairy", "egg", "nuts", "soy", "gluten"]);

function hydrate(spec: RecipeSpec): PublicRecipe {
  const fullMacros = recipeMacros(spec.ingredients, CATALOG_BY_ID);
  const perServing = roundMacros(scaleMacros(fullMacros, 1 / Math.max(1, spec.servings)));
  const dietTags = deriveRecipeTags(spec, CATALOG_BY_ID, perServing);
  const classifiable = {
    name: spec.name,
    description: spec.description,
    cuisine: spec.cuisine,
    mealType: spec.mealType,
    prepMinutes: spec.prepMinutes,
    cookMinutes: spec.cookMinutes,
    dietTags,
    instructions: spec.instructions,
    ingredients: spec.ingredients.map((ing) => ({
      canonicalId: ing.id,
      qty: ing.qty,
      optional: Boolean(ing.optional),
      note: ing.note ?? null,
    })),
  };

  const ingredients: PublicIngredient[] = spec.ingredients.map((ing) => {
    const product = CATALOG_BY_ID[ing.id];
    const name = product ? product.name.split("(")[0].trim() : ing.id.replace(/_/g, " ");
    const baseUnit = product?.baseUnit ?? "ct";
    return {
      id: ing.id,
      name,
      qty: ing.qty,
      baseUnit,
      formattedQty: fmtRecipeQty(Math.round(ing.qty * 100) / 100, baseUnit, ing.id),
      optional: Boolean(ing.optional),
      note: ing.note ?? null,
    };
  });

  return {
    id: spec.id,
    name: spec.name,
    emoji: spec.emoji,
    description: spec.description,
    cuisine: spec.cuisine,
    mealType: spec.mealType,
    servings: spec.servings,
    prepMinutes: spec.prepMinutes,
    cookMinutes: spec.cookMinutes,
    restMinutes: spec.restMinutes ?? 0,
    restLabel: spec.restLabel ?? null,
    totalMinutes: spec.prepMinutes + spec.cookMinutes,
    timeLabel: recipeTimeLabel({ prepMinutes: spec.prepMinutes, cookMinutes: spec.cookMinutes, restLabel: spec.restLabel }),
    dietTags: dietTags.filter((t) => !HIDDEN_TAGS.has(t)),
    styles: recipeStyles(classifiable),
    complexity: recipeComplexity(classifiable),
    macrosPerServing: perServing,
    ingredients,
    instructions: spec.instructions,
  };
}

export const PUBLIC_RECIPES: PublicRecipe[] = RECIPES.map(hydrate);
export const PUBLIC_RECIPES_BY_ID: Record<string, PublicRecipe> = Object.fromEntries(
  PUBLIC_RECIPES.map((r) => [r.id, r]),
);

/** Catalog cards omit ingredients and steps so the library page stays small. */
export type CatalogRecipe = Omit<PublicRecipe, "ingredients" | "instructions" | "dietTags" | "styles"> & {
  dietTags: string[];
  styles: PublicRecipe["styles"];
  ingredientNames: string[];
};

export function toCatalogRecipe(recipe: PublicRecipe): CatalogRecipe {
  const { ingredients, instructions, ...card } = recipe;
  void instructions;
  return { ...card, ingredientNames: ingredients.map((i) => i.name) };
}

export const CATALOG_RECIPES: CatalogRecipe[] = PUBLIC_RECIPES.map(toCatalogRecipe);

export const RECIPE_PAGE_SIZE = 24;

export function getPublicRecipe(id: string): PublicRecipe | null {
  return PUBLIC_RECIPES_BY_ID[id] ?? null;
}

export function getRelatedRecipes(recipe: PublicRecipe, limit = 6): PublicRecipe[] {
  const scored = PUBLIC_RECIPES.filter((r) => r.id !== recipe.id).map((r) => {
    let score = 0;
    if (r.mealType === recipe.mealType) score += 3;
    if (r.cuisine === recipe.cuisine) score += 3;
    if (r.styles.some((s) => recipe.styles.includes(s))) score += 2;
    if (r.complexity === recipe.complexity) score += 1;
    return { r, score };
  });
  scored.sort((a, b) => b.score - a.score || a.r.name.localeCompare(b.r.name));
  return scored.slice(0, limit).map((x) => x.r);
}

export function safeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}