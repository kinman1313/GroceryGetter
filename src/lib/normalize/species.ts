/**
 * Species guard for product matching. A raw ad name that says "pork" must never become a beef product, or
 * "salmon" a chicken one: the shopper would be priced, and sent to the store, for the wrong food.
 * Flyers often reuse generic cut words ("steak", "roast", "chops") across species, so the cut word alone
 * proves nothing; the species word in the same product mention decides.
 */
export type Species = "beef" | "pork" | "poultry" | "lamb" | "seafood";

const SPECIES_WORDS: [Species, RegExp][] = [
  ["pork", /(^|[^a-z0-9])(pork|porcine|puerco|cerdo|ham)(?=$|[^a-z0-9])/],
  ["beef", /(^|[^a-z0-9])(beef|angus|veal|res)(?=$|[^a-z0-9])/],
  ["poultry", /(^|[^a-z0-9])(chicken|turkey|pollo|pavo|duck|hen|poultry)(?=$|[^a-z0-9])/],
  ["lamb", /(^|[^a-z0-9])(lamb|cordero|mutton)(?=$|[^a-z0-9])/],
  ["seafood", /(^|[^a-z0-9])(salmon|tuna|cod|tilapia|shrimp|fish|halibut|mahi|trout|catfish|crab|lobster|scallops?|camarones?|pescado|swordfish|snapper|haddock|pollock|seafood)(?=$|[^a-z0-9])/],
];

const ITEM_SPECIES_TAGS: Species[] = ["beef", "pork", "poultry", "lamb", "seafood"];

export const speciesIn = (text: string): Set<Species> => new Set(SPECIES_WORDS.filter(([, re]) => re.test(text)).map(([s]) => s));

/** Sausage and franks are sold in every species (beef, pork, chicken, turkey), so the product carries no single animal and is never vetoed. */
export const itemSpecies = (tags: readonly string[]): Set<Species> => (tags.includes("mixed_species") ? new Set() : new Set(ITEM_SPECIES_TAGS.filter((s) => tags.includes(s))));

/** True when the text names a species and none of them is the product's own. Text naming no species never conflicts. */
export function speciesConflict(text: string, productTags: readonly string[]): boolean {
  const own = itemSpecies(productTags);
  if (!own.size) return false;
  const seen = speciesIn(text);
  if (!seen.size) return false;
  return ![...seen].some((s) => own.has(s));
}

const SEGMENT_BREAK = /,|;| or | and | & |\/| with | w\/ /g;

/** The product mention a position falls in: "Ribeye Steak or Pork Chops" has two ("ribeye steak", "pork chops"). */
export function segmentAt(name: string, position: number): string {
  let start = 0;
  let end = name.length;
  for (const m of name.matchAll(SEGMENT_BREAK)) {
    const at = m.index ?? 0;
    if (at + m[0].length <= position) start = at + m[0].length;
    else if (at >= position) { end = at; break; }
  }
  return name.slice(start, end);
}

/**
 * The veto the matcher uses: the mention's own species conflicts with the product, and the product's animal is not named
 * anywhere else in the ad. "Beef & Pork Meatballs" names beef, so beef products stay allowed; "Pork Steaks" does not.
 */
export function speciesVeto(fullName: string, segment: string, productTags: readonly string[]): boolean {
  if (!speciesConflict(segment, productTags)) return false;
  const own = itemSpecies(productTags);
  return ![...speciesIn(fullName)].some((sp) => own.has(sp));
}
