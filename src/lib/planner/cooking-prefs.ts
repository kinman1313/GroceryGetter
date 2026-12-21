import type { PlanRecipe } from "./types";

export const COOKING_STYLE_OPTIONS = [
  { id: "american_classic", label: "Classic American & Comfort", hint: "Meatloaf, pot roast, burgers, roasted chicken, casseroles" },
  { id: "tex_mex", label: "Mexican & Tex-Mex", hint: "Tacos, enchiladas, fajitas, burrito bowls, chili" },
  { id: "italian", label: "Italian & Pasta", hint: "Baked pasta, meatballs, marinara skillets, garlic noodles" },
  { id: "southern", label: "Southern & Homestyle", hint: "Slow-cooker pulled pork, Cajun skillets, hearty stews" },
  { id: "asian", label: "Asian-Inspired", hint: "Stir-fries, fried rice, teriyaki bowls, noodle skillets" },
  { id: "mediterranean", label: "Mediterranean & Fresh", hint: "Lemon-herb chicken, Greek bowls, roasted veggies" },
  { id: "indian", label: "Indian & Spiced", hint: "Curries, dals, tikka bowls, spiced chicken & lentils" },
  { id: "bowls_wraps", label: "Quick Bowls, Wraps & Salads", hint: "Meal-prep protein bowls, wraps, big dinner salads" },
] as const;

export type CookingStyleId = (typeof COOKING_STYLE_OPTIONS)[number]["id"];
export const COOKING_STYLE_IDS = COOKING_STYLE_OPTIONS.map((o) => o.id) as [CookingStyleId, ...CookingStyleId[]];

export const COOKING_SKILL_OPTIONS = [
  {
    id: "foolproof",
    label: "Keep It Foolproof",
    description: "I'm not much of a cook. Simple ingredients and minimal steps, please.",
  },
  {
    id: "everyday",
    label: "Everyday Home Cook",
    description: "Comfortable with familiar recipes, but nothing too complicated.",
  },
  {
    id: "confident",
    label: "Confident in the Kitchen",
    description: "I'm comfortable trying new recipes and cooking techniques.",
  },
  {
    id: "challenge",
    label: "Bring On the Challenge",
    description: "I enjoy experimenting with ingredients and more involved meals.",
  },
] as const;

export type CookingSkill = (typeof COOKING_SKILL_OPTIONS)[number]["id"];
export const COOKING_SKILL_IDS = COOKING_SKILL_OPTIONS.map((o) => o.id) as [CookingSkill, ...CookingSkill[]];

export const ADVENTUROUSNESS_OPTIONS = [
  {
    id: "stick",
    label: "Stick to What We Know",
    description: "Prioritize our favorite cooking styles almost exclusively.",
  },
  {
    id: "mix",
    label: "Mix It Up Occasionally",
    description: "Mostly familiar favorites, with something new occasionally.",
  },
  {
    id: "surprise",
    label: "Surprise Us",
    description: "We're open to discovering new meals and cuisines.",
  },
] as const;

export type Adventurousness = (typeof ADVENTUROUSNESS_OPTIONS)[number]["id"];
export const ADVENTUROUSNESS_IDS = ADVENTUROUSNESS_OPTIONS.map((o) => o.id) as [Adventurousness, ...Adventurousness[]];

export type CookingPrefInput = {
  cuisinePrefs?: string[];
  cookingSkill?: CookingSkill;
  adventurousness?: Adventurousness;
};

type ClassifiableRecipe = Pick<
  PlanRecipe,
  "name" | "description" | "cuisine" | "mealType" | "prepMinutes" | "cookMinutes" | "dietTags" | "instructions" | "ingredients"
>;

const MAIN_MEALS = new Set(["lunch", "dinner"]);
const BOWL_WRAP_RE = /\b(bowl|wrap|salad|quesadilla|sandwich|melt|sub|pita|taco salad)\b/i;
const SOUTHERN_RE = /\b(bbq|barbecue|cajun|creole|jambalaya|gumbo|pulled pork|pot roast|chili|skillet|stew|sloppy joe|cornbread|smoked|biscuit|gravy)\b/i;
const PANTRY_TRIVIALS = new Set(["spices", "cooking_oil", "olive_oil", "butter"]);

/**
 * Maps a recipe onto 1–2 everyday home-cooking style lanes so narrow households still have rich
 * choices without sacrificing savings.
 */
export function recipeStyles(r: Pick<ClassifiableRecipe, "name" | "description" | "cuisine" | "dietTags">): CookingStyleId[] {
  const styles = new Set<CookingStyleId>();
  const cu = r.cuisine.toLowerCase();
  const text = `${r.name} ${r.description}`;

  if (cu === "american" || cu === "european") styles.add("american_classic");
  if (cu === "mexican" || cu === "latin") styles.add("tex_mex");
  if (cu === "italian") styles.add("italian");
  if (cu === "cajun") styles.add("southern");
  if (cu === "asian") styles.add("asian");
  if (cu === "mediterranean" || cu === "french") styles.add("mediterranean");
  if (cu === "indian") styles.add("indian");

  // Secondary cross-lane affinities for homestyle comfort & quick bowls/wraps
  if ((cu === "american" || cu === "cajun") && (SOUTHERN_RE.test(text) || r.dietTags.includes("slow_cooker") || r.dietTags.includes("comfort"))) {
    styles.add("southern");
  }
  if (BOWL_WRAP_RE.test(text)) {
    styles.add("bowls_wraps");
  }
  if (styles.size === 0) styles.add("american_classic");
  return [...styles];
}

/**
 * Derives kitchen complexity on a 1–4 scale aligned with CookingSkill:
 *   1 = Keep It Foolproof (few ingredients, short steps, quick/one-pan/slow-cooker)
 *   2 = Everyday Home Cook
 *   3 = Confident in the Kitchen
 *   4 = Bring On the Challenge (longer active cooking, more ingredients & steps)
 */
export function recipeComplexity(r: Pick<ClassifiableRecipe, "prepMinutes" | "cookMinutes" | "dietTags" | "instructions" | "ingredients">): 1 | 2 | 3 | 4 {
  const active = r.dietTags.includes("slow_cooker") ? r.prepMinutes : r.prepMinutes + r.cookMinutes;
  const coreIngs = r.ingredients.filter((i) => !i.optional && !PANTRY_TRIVIALS.has(i.canonicalId)).length;
  const steps = r.instructions.length;
  const tags = r.dietTags;

  let score = 0;
  if (active > 45) score += 2;
  else if (active > 30) score += 1;

  if (coreIngs >= 9) score += 2;
  else if (coreIngs >= 7) score += 1;

  if (steps >= 6) score += 2;
  else if (steps >= 4) score += 1;

  if (tags.includes("special")) score += 1;
  if (tags.includes("quick") || tags.includes("one_pan") || tags.includes("slow_cooker")) score -= 1;

  if (score <= 0) return 1;
  if (score <= 2) return 2;
  if (score <= 4) return 3;
  return 4;
}

export function matchesCookingStyle(r: Pick<ClassifiableRecipe, "name" | "description" | "cuisine" | "dietTags">, prefs: readonly string[] | undefined): boolean {
  if (!prefs?.length) return true;
  const styles = recipeStyles(r);
  return styles.some((s) => prefs.includes(s));
}

/**
 * True when repeating the same cuisine 3 dinners in a row should be penalized.
 * Disabled when a household explicitly picked "Stick to What We Know" with favorite styles.
 */
export function cuisineStreakApplies(c: CookingPrefInput): boolean {
  return !(c.adventurousness === "stick" && (c.cuisinePrefs?.length ?? 0) > 0);
}

/**
 * Per-slot score adjustment for greedy selection and single-slot swaps.
 * Returns 0 when preferences are at defaults so existing behavior is unchanged.
 */
export function cookingPrefSlotBonus(r: ClassifiableRecipe, mealType: string, c: CookingPrefInput): number {
  const isMain = MAIN_MEALS.has(mealType);
  let bonus = 0;

  // 1. Cuisine style affinity (weighted by adventurousness; strongest on lunches & dinners)
  if (c.cuisinePrefs?.length) {
    const match = matchesCookingStyle(r, c.cuisinePrefs);
    const adv = c.adventurousness ?? "mix";
    const scale = isMain ? 1 : 0.35;
    if (adv === "stick") bonus += (match ? 0.95 : -0.85) * scale;
    else if (adv === "mix") bonus += (match ? 0.5 : -0.3) * scale;
    else bonus += (match ? 0.18 : 0) * scale; // surprise
  }

  // 2. Kitchen comfort level (upper-bound curve: never punishes simple breakfasts/lunches)
  const skill = c.cookingSkill ?? "everyday";
  if (skill !== "everyday") {
    const tier = recipeComplexity(r);
    if (skill === "foolproof") {
      if (tier === 1) bonus += isMain ? 0.65 : 0.25;
      else if (tier === 2) bonus += isMain ? 0.1 : 0;
      else if (tier === 3) bonus -= isMain ? 0.75 : 0.35;
      else bonus -= isMain ? 1.4 : 0.6;
    } else if (skill === "confident") {
      if (mealType === "dinner" && (tier === 2 || tier === 3)) bonus += 0.2;
    } else if (skill === "challenge") {
      if (mealType === "dinner" && tier >= 3) bonus += tier === 4 ? 0.55 : 0.3;
    }
  }

  return bonus;
}

/**
 * Whole-plan objective adjustment in cents (negative = reward, positive = penalty).
 * Evaluated inside `assemble()` alongside cost, macros, and variety; hard caps still dominate.
 */
export function cookingPrefPlanCents(slots: { mealType: string; recipe: PlanRecipe }[], c: CookingPrefInput): number {
  let cents = 0;
  const prefs = c.cuisinePrefs ?? [];
  const adv = c.adventurousness ?? "mix";
  const skill = c.cookingSkill ?? "everyday";

  for (const s of slots) {
    const isMain = MAIN_MEALS.has(s.mealType);

    if (prefs.length > 0 && isMain) {
      const match = matchesCookingStyle(s.recipe, prefs);
      if (adv === "stick") cents += match ? -420 : 380;
      else if (adv === "mix") cents += match ? -220 : 120;
      else cents += match ? -75 : 0;
    }

    if (skill !== "everyday") {
      const tier = recipeComplexity(s.recipe);
      if (skill === "foolproof") {
        if (tier === 1) cents -= isMain ? 240 : 60;
        else if (tier === 3) cents += isMain ? 360 : 140;
        else if (tier === 4) cents += isMain ? 720 : 280;
      } else if (skill === "confident") {
        if (s.mealType === "dinner" && (tier === 2 || tier === 3)) cents -= 80;
      } else if (skill === "challenge") {
        if (s.mealType === "dinner" && tier >= 3) cents -= tier === 4 ? 260 : 130;
      }
    }
  }

  // Extra cross-cuisine spread reward when the household explicitly asks to be surprised
  if (adv === "surprise") {
    const distinctStyles = new Set(slots.filter((s) => MAIN_MEALS.has(s.mealType)).flatMap((s) => recipeStyles(s.recipe))).size;
    cents -= distinctStyles * 90;
  }

  return cents;
}

export function styleLabel(id: string): string {
  return COOKING_STYLE_OPTIONS.find((o) => o.id === id)?.label ?? id;
}

export function skillLabel(id: CookingSkill | undefined): string {
  return COOKING_SKILL_OPTIONS.find((o) => o.id === id)?.label ?? "Everyday Home Cook";
}

export function adventurousnessLabel(id: Adventurousness | undefined): string {
  return ADVENTUROUSNESS_OPTIONS.find((o) => o.id === id)?.label ?? "Mix It Up Occasionally";
}