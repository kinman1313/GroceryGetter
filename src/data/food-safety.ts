/**
 * Food safety for recipe instructions. Minimum safe internal temperatures follow the USDA / FoodSafety.gov chart:
 *   beef, pork, veal and lamb steaks, chops and roasts  145°F, then rest at least 3 minutes
 *   ground meats and fresh sausage                       160°F
 *   all poultry (whole, parts, ground)                   165°F
 *   fish and shellfish                                   145°F (shrimp: flesh pearly and opaque)
 * No recipe may tell a cook to stop below these, and every recipe with raw meat, poultry or fish
 * ends with a step that says to verify the final temperature with a food thermometer.
 */

export type SafetyKind = "cut" | "ground" | "poultry" | "fish" | "shrimp";

export const SAFE_MIN_F: Record<SafetyKind, number> = { cut: 145, ground: 160, poultry: 165, fish: 145, shrimp: 145 };
export const CUT_REST_MINUTES = 3;

/** Raw protein catalog ids and the USDA category each falls under. */
export const RAW_PROTEIN_KIND: Record<string, SafetyKind> = {
  beef_steak: "cut", beef_chuck_roast: "cut", beef_stew_meat: "cut", lamb: "cut",
  pork_chops: "cut", pork_loin: "cut", pork_shoulder: "cut", pork_belly: "cut", pork_ribs: "cut",
  ground_beef: "ground", ground_pork: "ground", sausage: "ground",
  chicken_breast: "poultry", chicken_thighs: "poultry", chicken_drumsticks: "poultry", chicken_wings: "poultry", whole_chicken: "poultry",
  turkey_breast: "poultry", ground_turkey: "poultry", ground_chicken: "poultry", chicken_sausage: "poultry",
  salmon: "fish", tilapia: "fish", cod: "fish", shrimp: "shrimp",
};

/**
 * Catalog items that are meat, poultry or fish but need no raw-cooking temperature: ready-to-eat, cured,
 * pre-cooked or heated per the package. Anything in the catalog's Meat & Seafood aisle must be in one list
 * or the other (a test enforces it), so a new raw item cannot slip past the safety step.
 */
export const READY_TO_EAT_PROTEIN = new Set(["bacon", "hot_dogs", "deli_turkey", "deli_ham", "rotisserie_chicken", "frozen_fish", "canned_tuna", "canned_salmon", "ham_whole", "turkey_bacon", "crab", "smoked_salmon", "canned_chicken", "chicken_broth"]);

export function safetyKindsFor(ingredientIds: string[]): SafetyKind[] {
  const kinds = new Set<SafetyKind>();
  for (const id of ingredientIds) {
    const k = RAW_PROTEIN_KIND[id];
    if (k) kinds.add(k);
  }
  return [...kinds];
}

/** The strictest minimum a recipe's raw proteins call for, or null when it has none. */
export function strictestMinF(kinds: SafetyKind[]): number | null {
  return kinds.length ? Math.max(...kinds.map((k) => SAFE_MIN_F[k])) : null;
}

/** The closing step for a recipe, naming only the proteins it actually contains. */
export function foodSafetyStep(kinds: SafetyKind[]): string | null {
  if (!kinds.length) return null;
  const parts: string[] = [];
  if (kinds.includes("cut")) parts.push(`beef, pork and lamb steaks, chops and roasts to ${SAFE_MIN_F.cut}°F, then rest at least ${CUT_REST_MINUTES} minutes before cutting`);
  if (kinds.includes("ground")) parts.push(`ground meat and raw sausage to ${SAFE_MIN_F.ground}°F`);
  if (kinds.includes("poultry")) parts.push(`chicken and turkey to ${SAFE_MIN_F.poultry}°F`);
  if (kinds.includes("fish") || kinds.includes("shrimp")) {
    const bits: string[] = [];
    if (kinds.includes("fish")) bits.push(`fish to ${SAFE_MIN_F.fish}°F`);
    if (kinds.includes("shrimp")) bits.push("shrimp until the flesh is pearly and opaque");
    parts.push(bits.join(" and "));
  }
  return `Food safety: confirm the final temperature with a food thermometer in the thickest part (not touching bone). Cook ${parts.join("; ")}. Color alone is not a reliable sign of doneness.`;
}

type RecipeLike = { ingredients: { id: string; optional?: boolean }[]; instructions: string[] };

/** Append the verified-final-temperature step to a recipe (once). */
export function withFoodSafety<T extends RecipeLike>(recipe: T): T {
  const step = foodSafetyStep(safetyKindsFor(recipe.ingredients.filter((x) => !x.optional).map((x) => x.id)));
  if (!step || recipe.instructions.includes(step)) return recipe;
  return { ...recipe, instructions: [...recipe.instructions, step] };
}

/**
 * Doneness temperatures a recipe's own text tells the cook to stop at ("until 145°F", "reads 165°F",
 * "to 145°F", "135°F inside"). Oven and pan temperatures ("bake at 400°F") are not doneness temperatures.
 */
export function donenessTempsIn(text: string): number[] {
  const out: number[] = [];
  const patterns = [
    /\b(?:until|to|reads?|reaches?|registers?|hits?)\s+(?:a\s+(?:food\s+)?thermometer\s+(?:in\s+the\s+[^.]*?\s+)?reads?\s+)?(\d{2,3})\s*°\s*F\b/gi,
    /\b(\d{2,3})\s*°\s*F\s+(?:inside|internal|in the (?:thigh|thickest|breast|center))/gi,
    /\bthermometer\b[^.]*?\b(\d{2,3})\s*°\s*F\b/gi,
    /\binternal(?:ly)?\b[^.]*?\b(\d{2,3})\s*°\s*F\b/gi,
  ];
  for (const re of patterns) for (const m of text.matchAll(re)) out.push(Number(m[1]));
  return out;
}
