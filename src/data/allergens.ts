/**
 * Allergen safety rules shared by the recipe tagger, the planner, meal swaps and deal pricing.
 *
 * An allergy is a safety rule, not a preference, so every check here errs toward "contains":
 * - optional ingredients count (a fish-allergic shopper should never see "optional anchovies");
 * - ingredient notes, recipe names and descriptions are scanned for hidden sources
 *   (Worcestershire and Caesar dressing carry anchovy, oyster and fish sauce are fish);
 * - an ad item whose name names an allergen is never bought for an allergic household, even when
 *   it was matched to a generic product (fish sauce is sold as "Asian pantry", next to soy sauce).
 */

/** Allergen ids as stored on profiles (see ALLERGEN_OPTIONS). */
export type AllergenId = "dairy" | "egg" | "nuts" | "soy" | "fish" | "gluten";
export const ALLERGEN_IDS: AllergenId[] = ["dairy", "egg", "nuts", "soy", "fish", "gluten"];

/** The catalog product tag that marks a product as containing the allergen. */
export const ALLERGEN_PRODUCT_TAG: Record<AllergenId, string> = { dairy: "dairy", egg: "egg", nuts: "nut", soy: "soy", fish: "seafood", gluten: "gluten" };

/** The recipe tag a recipe must carry to be safe for the allergen. */
export const ALLERGEN_FREE_TAG: Record<AllergenId, string> = { dairy: "dairy_free", egg: "egg_free", nuts: "nut_free", soy: "soy_free", fish: "fish_free", gluten: "gluten_free" };

/** Products that contain gluten (wheat, barley, rye or oats that are not certified gluten-free). */
export const GLUTEN_IDS = new Set(["pasta", "bread", "tortillas", "buns", "bagels_muffins", "flour", "crackers", "cereal", "soy_sauce", "frozen_pizza", "frozen_breakfast", "frozen_chicken_nuggets", "frozen_fish", "canned_soup", "granola_bars", "oats", "frozen_meals"]);

/**
 * Words that reveal an allergen in free text (ingredient notes, recipe names, ad item names).
 * "Fish / shellfish" on the profile covers both, so shellfish words are in the fish list.
 */
const PATTERNS: Record<AllergenId, RegExp> = {
  fish: /\b(fish|fishes|fillets? of fish|anchov(y|ies)|worcestershire|caesar|fish sauce|nam pla|nuoc mam|oyster sauce|oysters?|bonito|dashi|katsuobushi|furikake|tuna|salmon|cod|codfish|tilapia|swai|basa|pollock|haddock|halibut|mahi(-| )?mahi|mahi|catfish|trout|sardines?|mackerel|herring|snapper|flounder|sole|perch|bass|lox|caviar|roe|surimi|imitation crab|seafood|shellfish|shrimp|prawns?|camar[oó]n(es)?|crab|crabs|lobster|langostino|crawfish|crayfish|clams?|mussels?|scallops?|squid|calamari|octopus|cioppino|paella|gumbo|bouillabaisse|po'? ?boy)\b/i,
  nuts: /\b(nuts?|peanuts?|peanut butter|almonds?|almond (milk|flour|butter)|cashews?|walnuts?|pecans?|pistachios?|hazelnuts?|filberts?|macadamias?|brazil nuts?|pine nuts?|pignoli|nutella|praline|marzipan|frangipane|satay|pesto|trail mix|mixed nuts|nut butter|nut thins)\b/i,
  egg: /\b(eggs?|egg whites?|egg yolks?|mayo|mayonnaise|aioli|meringue|custard|hollandaise|bearnaise|frittata|quiche|omelets?|omelettes?|french toast|egg noodles|caesar)\b/i,
  soy: /\b(soy|soya|soybeans?|soy sauce|tamari|shoyu|tofu|tempeh|edamame|miso|natto|teriyaki|hoisin|ponzu|soy milk)\b/i,
  dairy: /\b(milk|whole milk|buttermilk|butter|ghee|cream|heavy cream|sour cream|half(-| and )half|cheese|cheddar|mozzarella|parmesan|parmigiano|ricotta|feta|cotija|queso|paneer|yogurt|yoghurt|kefir|whey|casein|alfredo|ranch)\b/i,
  gluten: /\b(wheat|flour|breadcrumbs?|bread crumbs|panko|bread|buns?|rolls?|bagels?|pasta|spaghetti|macaroni|penne|orzo|noodles|couscous|barley|rye|bulgur|farro|seitan|semolina|croutons?|crackers?|pita|naan|flour tortillas?|beer|soy sauce|teriyaki|hoisin)\b/i,
};

/** Phrases that look like an allergen word but are not (applied before PATTERNS). */
const FALSE_FRIENDS: Partial<Record<AllergenId, RegExp>> = {
  fish: /\b(swedish fish|goldfish( crackers)?|fish-shaped|cape cod)\b/gi,
  nuts: /\b(butternut( squash)?|nutmeg|coconuts?( milk| cream| water| oil| flakes| aminos)?|water chestnuts?|nutritional yeast|doughnuts?|donuts?|nutrition|nut-free|peanut-free|nut free|peanut free)\b/gi,
  egg: /\b(eggplants?|egg-free|egg free|eggless|vegan mayo)\b/gi,
  soy: /\b(soy-free|soy free)\b/gi,
  dairy: /\b(peanut butter|almond butter|nut butter|sunflower butter|seed butter|apple butter|cocoa butter|shea butter|butternut( squash)?|butter beans?|butterscotch|coconut (milk|cream)|almond milk|oat milk|soy milk|rice milk|cashew milk|cream of tartar|dairy-free|dairy free|non-dairy|nondairy|vegan (cheese|butter)|milk thistle|milkweed|cream soda|olive ranch|butter lettuce)\b/gi,
  gluten: /\b(gluten-free|gluten free|rice noodles|rice flour|almond flour|coconut flour|corn flour|chickpea flour|cassava flour|tapioca flour|corn tortillas?|buckwheat|cauliflower bread|rice bread|spaghetti squash|root beer|ginger beer)\b/gi,
};

const textHas = (text: string, a: AllergenId): boolean => {
  if (!text) return false;
  const cleaned = FALSE_FRIENDS[a] ? text.replace(FALSE_FRIENDS[a]!, " ") : text;
  return PATTERNS[a].test(cleaned);
};

/** True when free text (an ad item name, an ingredient note) names the allergen. */
export function textMentionsAllergen(text: string | null | undefined, allergen: string): boolean {
  if (!text || !isAllergenId(allergen)) return false;
  return textHas(text, allergen);
}

export const isAllergenId = (a: string): a is AllergenId => (ALLERGEN_IDS as string[]).includes(a);

type ProductLike = { id: string; tags: string[] };
/** True when a catalog product contains the allergen (by its tags, or by id for gluten). */
export function productHasAllergen(p: ProductLike | undefined, allergen: AllergenId): boolean {
  if (!p) return false;
  if (allergen === "gluten") return GLUTEN_IDS.has(p.id) || p.tags.includes("gluten");
  return p.tags.includes(ALLERGEN_PRODUCT_TAG[allergen]);
}

/**
 * Free-text checks on recipe notes only run for the allergens whose notes name a specific product
 * ("or Worcestershire", "Caesar dressing", "fish sauce"). Gluten and dairy words in notes are too often
 * descriptive ("for crumbs", "butter lettuce") and both are already decided by the ingredient products.
 */
const NOTE_SCANNED: AllergenId[] = ["fish", "nuts", "soy", "egg"];

type IngredientLike = { id: string; optional?: boolean | null; note?: string | null };
type RecipeLike = { name: string; description?: string | null; ingredients: IngredientLike[] };

/** Every allergen a recipe contains, counting optional ingredients and hidden sources named in notes. */
export function recipeAllergens(recipe: RecipeLike, catalog: Record<string, ProductLike | undefined>): Set<AllergenId> {
  const out = new Set<AllergenId>();
  for (const a of ALLERGEN_IDS) {
    for (const ing of recipe.ingredients) {
      if (productHasAllergen(catalog[ing.id], a)) { out.add(a); break; }
      if (NOTE_SCANNED.includes(a) && ing.note && textHas(ing.note, a)) { out.add(a); break; }
    }
    // A dish named for fish or nuts ("Tuna Melts", "Satay") is never safe, whatever its ingredient list says.
    if (!out.has(a) && (a === "fish" || a === "nuts") && textHas(`${recipe.name}. ${recipe.description ?? ""}`, a)) out.add(a);
  }
  return out;
}

/** True when an ad item must not be bought for a household with these allergens. */
export function dealUnsafeFor(rawName: string | null | undefined, allergens: readonly string[]): boolean {
  return allergens.some((a) => textMentionsAllergen(rawName, a));
}

/** Union of allergen lists (household members, the plan's saved constraints, the viewer's profile). */
export function mergeAllergens(...lists: (readonly string[] | null | undefined)[]): string[] {
  return [...new Set(lists.flatMap((l) => l ?? []).filter(isAllergenId))].sort();
}
