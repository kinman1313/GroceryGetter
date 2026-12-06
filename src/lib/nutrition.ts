import type { MacroTargets, Nutrition } from "@/db/schema";
import type { CatalogItem } from "@/data/catalog";

export type IngredientLine = { id: string; qty: number; optional?: boolean };

export const EMPTY_MACROS: MacroTargets = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };

/** Grams for a quantity in a catalog item's base unit. */
export function gramsOf(item: Pick<CatalogItem, "gramsPerBaseUnit">, qty: number): number {
  return qty * item.gramsPerBaseUnit;
}

export function macrosFromNutrition(n: Nutrition, grams: number): MacroTargets {
  const f = grams / 100;
  return { calories: n.kcal * f, proteinG: n.proteinG * f, carbsG: n.carbsG * f, fatG: n.fatG * f };
}

export function addMacros(a: MacroTargets, b: MacroTargets): MacroTargets {
  return { calories: a.calories + b.calories, proteinG: a.proteinG + b.proteinG, carbsG: a.carbsG + b.carbsG, fatG: a.fatG + b.fatG };
}

export function scaleMacros(a: MacroTargets, k: number): MacroTargets {
  return { calories: a.calories * k, proteinG: a.proteinG * k, carbsG: a.carbsG * k, fatG: a.fatG * k };
}

export function roundMacros(a: MacroTargets): MacroTargets {
  return { calories: Math.round(a.calories), proteinG: Math.round(a.proteinG), carbsG: Math.round(a.carbsG), fatG: Math.round(a.fatG) };
}

/** Total macros for a full recipe (all servings), skipping optional ingredients and unknown ids. */
export function recipeMacros(ingredients: IngredientLine[], catalog: Record<string, CatalogItem>, includeOptional = false): MacroTargets {
  let total = EMPTY_MACROS;
  for (const ing of ingredients) {
    if (ing.optional && !includeOptional) continue;
    const item = catalog[ing.id];
    if (!item) continue;
    total = addMacros(total, macrosFromNutrition(item.nutritionPer100g, gramsOf(item, ing.qty)));
  }
  return total;
}

/** Sensible default daily targets for an adult, used when a user has not set their own. */
export const DEFAULT_MACROS: MacroTargets = { calories: 2000, proteinG: 110, carbsG: 230, fatG: 65 };

/** Mifflin-St Jeor style helper for onboarding (sex-neutral average, activity factor). */
export function suggestMacros(opts: { goal: "maintain" | "lose" | "gain" | "high_protein"; activity?: "low" | "moderate" | "high" }): MacroTargets {
  const base = opts.activity === "high" ? 2400 : opts.activity === "low" ? 1800 : 2100;
  const calories = opts.goal === "lose" ? base - 400 : opts.goal === "gain" ? base + 300 : base;
  const proteinG = opts.goal === "high_protein" || opts.goal === "gain" ? Math.round(calories * 0.3 / 4) : Math.round(calories * 0.22 / 4);
  const fatG = Math.round((calories * 0.3) / 9);
  const carbsG = Math.round((calories - proteinG * 4 - fatG * 9) / 4);
  return { calories, proteinG, carbsG, fatG };
}
