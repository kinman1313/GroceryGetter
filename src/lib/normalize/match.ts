import { CATALOG, type CatalogItem } from "@/data/catalog";
import { segmentAt, speciesConflict, speciesIn, speciesVeto, itemSpecies } from "./species";

export type MatchResult = { item: CatalogItem; confidence: number; synonym: string; position: number };

/** Flipp L2 categories we treat as groceries. Anything else is non-food and skipped for matching. */
export const FOOD_CATEGORIES = new Set(["Food Items", "Beverages", "Food Service", null, undefined, ""]);

const NON_FOOD_WORDS = [
  "detergent", "laundry", "tide", "gain pods", "persil", "fabric softener", "dryer sheets", "downy", "clorox", "lysol", "swiffer", "febreze", "glad bags", "ziploc", "hefty", "reynolds", "charmin", "bounty", "cottonelle", "scott tissue", "pampers", "huggies", "purina", "pedigree", "iams", "friskies", "fancy feast", "meow mix", "blue buffalo", "shampoo", "conditioner", "toilet", "paper towel", "paper towels", "bath tissue", "diaper", "diapers", "dog food", "cat food", "litter", "batteries", "battery", "deodorant", "toothpaste",
  "toothbrush", "mouthwash", "body wash", "soap", "lotion", "razor", "shave", "bleach", "cleaner", "dish soap", "dishwasher", "trash bag", "trash bags", "foil", "plastic wrap", "storage bag", "storage bags",
  "candle", "light bulb", "charcoal", "propane", "vitamin", "vitamins", "supplement", "tylenol", "advil", "ibuprofen", "allergy", "cough", "cold medicine", "makeup", "mascara", "nail polish", "hair color",
  "tampon", "pads ", "feminine", "pet food", "dog treats", "cat treats", "puppy", "kitten", "wipes", "formula", "baby food", "sunscreen", "insect", "fertilizer", "mulch", "potting", "bird seed", "birdseed",
  "antifreeze", "motor oil", "windshield", "toy", "toys", "plush", "gift card", "electronics", "headphones", "tv ", "television", "laptop", "printer", "ink", "apparel", "t-shirt", "shoes", "socks",
  "cookware", "skillet set", "bakeware", "utensils", "cutlery set", "towel", "towels", "bedding", "pillow", "blanket", "air fryer", "blender", "coffee maker", "vacuum", "mop", "broom", "sponge", "sponges",
  "cups paper", "paper plates", "plates", "napkins", "forks", "spoons", "cutlery", "tableware", "ornament", "decor", "wrapping paper", "gift wrap", "greeting card", "balloon", "party favor", "school supplies",
  "notebook", "pens", "pencils", "markers", "crayons", "glue", "tape", "scissors", "lighter", "matches", "ice melt", "pool", "chlorine", "cologne", "perfume", "fragrance", "hair spray", "hairspray", "gel ",
  "contact lens", "eye drops", "reading glasses", "sunglasses", "heating pad", "thermometer", "first aid", "band-aid", "bandages", "nicotine", "cigarette", "cigarettes", "cigar", "tobacco", "vape",
  "beer", "wine", "vodka", "whiskey", "whisky", "tequila", "rum", "bourbon", "seltzer hard", "hard seltzer", "white claw", "truly", "lager", "ipa", "champagne", "prosecco", "liquor", "cocktail",
];

const RAW_CATEGORIES = new Set(["Produce", "Dairy & Eggs", "Meat & Seafood"]);
const PREPARED_RE = /\b(homemade|house-?made|stuffed|platter|entr[ée]e|sandwich|wrap|burrito|taco kit|pizza|casserole|lasagna|in garlic|with spinach|with feta|with cheese|parmesan|alfredo|marinara|soup|dip|kabob|kebab|skewer)s?\b/;

const normalize = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .replace(/[®™©]/g, " ")
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9'&%./+-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const phraseRe = (p: string) => new RegExp(`(^|[^a-z0-9])${escapeRe(normalize(p)).replace(/ /g, "[\\s-]+")}(s|es)?(?=$|[^a-z0-9])`, "i");

type Compiled = { item: CatalogItem; syn: { text: string; re: RegExp; words: number }[]; excl: RegExp[] };
let compiled: Compiled[] | null = null;
function compile(): Compiled[] {
  if (compiled) return compiled;
  compiled = CATALOG.map((item) => ({
    item,
    syn: [...new Set([item.name.split("(")[0].trim(), ...item.synonyms])]
      .filter((s) => s.length >= 2)
      .map((s) => ({ text: s, re: phraseRe(s), words: s.trim().split(/\s+/).length })),
    excl: item.excludeTerms.map((e) => phraseRe(e)),
  }));
  return compiled;
}

let byId: Map<string, Compiled> | null = null;
const compiledById = () => (byId ??= new Map(compile().map((c) => [c.item.id, c])));

export function isLikelyNonFood(name: string | null | undefined, flippCategory?: string | null): boolean {
  if (flippCategory && !FOOD_CATEGORIES.has(flippCategory)) return true;
  let n = ` ${normalize(name)} `;
  // Groceries whose names contain a non-food word: "Whole Vitamin D Milk" (how Walmart names every milk), vitaminwater,
  // root beer, wine vinegar. Only the phrase is set aside, so "Vitamin D3 Gummies" still reads as non-food.
  n = n.replace(/ vitamin d (?=(?:[a-z0-9%.-]+ ){0,3}milk )/g, " ").replace(/ (vitamin water|vitaminwater|root beer|ginger beer|(?:red |white |rice )?wine vinegar) /g, "  ");
  return NON_FOOD_WORDS.some((w) => n.includes(` ${w.trim()} `) || (w.endsWith(" ") && n.includes(` ${w}`)));
}

/**
 * Match a raw flyer item name to a canonical product.
 * Scoring: longest synonym phrase wins; earlier position in the name breaks ties (flyers list the
 * primary product first: "Round Mangos, or Russet Potatoes"). Exclusion phrases veto a candidate.
 */
export function matchCanonical(rawName: string, opts: { flippCategory?: string | null; threshold?: number } = {}): MatchResult | null {
  if (!rawName) return null;
  if (isLikelyNonFood(rawName, opts.flippCategory)) return null;
  const name = normalize(rawName);
  const candidates: MatchResult[] = [];
  for (const c of compile()) {
    let best: { text: string; words: number; position: number } | null = null;
    for (const s of c.syn) {
      const m = s.re.exec(name);
      if (!m) continue;
      const position = m.index + m[1].length;
      // "Pork Steaks" must not match the beef "steak" synonym: the species named in the same mention has to agree.
      if (speciesVeto(name, segmentAt(name, position), c.item.tags)) continue;
      if (!best || s.words > best.words || (s.words === best.words && position < best.position)) best = { text: s.text, words: s.words, position };
    }
    if (!best) continue;
    if (c.excl.some((re) => re.test(name))) continue;
    const specificity = Math.min(1, 0.6 + 0.15 * best.words);
    candidates.push({ item: c.item, confidence: specificity, synonym: best.text, position: best.position });
  }
  if (!candidates.length) return null;
  // Segment = which comma / "or" / slash separated product mention the synonym sits in. The first
  // mention is the primary product ("Round Mangos, or Russet Potatoes"); within a segment the most
  // specific (longest) synonym wins.
  const segmentOf = (pos: number) => (name.slice(0, pos).match(/,| or |\//g) || []).length;
  candidates.sort((a, b) => {
    const sa = segmentOf(a.position);
    const sb = segmentOf(b.position);
    if (sa !== sb) return sa - sb;
    const wa = a.synonym.split(/\s+/).length;
    const wb = b.synonym.split(/\s+/).length;
    if (wa !== wb) return wb - wa;
    return a.position - b.position;
  });
  // A protein named in the same product mention is the product: "Cheddar Bay Biscuit Cod" is fish with a cheese-biscuit
  // topping, not cheese. Filing it as cheese would hide it from fish and shellfish shoppers' item lists and price it by the wrong unit.
  const protein = candidates.find((c) => c.item.category === "Meat & Seafood" && segmentOf(c.position) === segmentOf(candidates[0].position));
  const top = candidates[0].item.category === "Dairy & Eggs" && protein ? protein : candidates[0];
  // Prepared dishes that merely contain a raw ingredient ("Homemade Chicken with Spinach", "Mussels in Garlic Butter").
  if (RAW_CATEGORIES.has(top.item.category) && PREPARED_RE.test(name)) return null;
  let confidence = top.confidence;
  // Multi-product listings ("A, B or C") lower confidence.
  const alternatives = candidates.filter((c) => c.item.id !== top.item.id && c.position !== top.position);
  if (alternatives.length && / or |, |\//.test(name)) confidence *= 0.8;
  if (/\borganic\b/.test(name)) confidence *= 0.95;
  const threshold = opts.threshold ?? 0.5;
  return confidence >= threshold ? { ...top, confidence } : null;
}

/**
 * Whether a stored ad name still agrees with the product it was matched to. Rows matched before the species guard
 * existed can carry a wrong product (pork steaks filed as beef steak); the planner and deal search use this to
 * drop them until the next ingest re-matches them.
 */
export function dealNameFitsProduct(rawName: string, canonicalId: string): boolean {
  const entry = compiledById().get(canonicalId);
  if (!entry || !itemSpecies(entry.item.tags).size) return true;
  const item = entry.item;
  const name = normalize(rawName);
  const synonyms = entry.syn;
  let mentioned = false;
  for (const s of synonyms) {
    const m = s.re.exec(name);
    if (!m) continue;
    mentioned = true;
    if (!speciesVeto(name, segmentAt(name, m.index + m[1].length), item.tags)) return true;
  }
  if (mentioned) return false;
  // No synonym in the text (re-matched by an older rule): fall back to the whole name.
  const seen = speciesIn(name);
  return seen.size === 0 || !speciesConflict(name, item.tags);
}
