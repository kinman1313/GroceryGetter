import type { CatalogItem } from "@/data/catalog";
import { extractSizes, pickSize, unrecognizedSizeToken } from "./units";
import { parsePrice, type RawPriceInput } from "./price";
import { matchCanonical, isLikelyNonFood } from "./match";
import type { DealConditions, DealType } from "@/db/schema";

export type RawDealInput = RawPriceInput & {
  name: string;
  flippCategory?: string | null;
  /** Fine print that may state the package size ("12-16 oz, Select Varieties") when the name does not. */
  sizeText?: string | null;
};

export type NormalizedDeal = {
  canonicalId: string | null;
  canonical: CatalogItem | null;
  matchConfidence: number;
  category: string;
  isFood: boolean;
  dealType: DealType;
  priceCents: number | null;
  originalPriceCents: number | null;
  /** The store's regular package price learned from its own past prices; set by applyLearnedRegular. */
  historyRegularCents: number | null;
  qtyRequired: number;
  packageQty: number | null;
  packageUnit: string | null;
  pricePerUnitMicros: number | null;
  discountPct: number | null;
  dealScore: number;
  conditions: DealConditions;
  notes: string[];
  skip: boolean;
};

export const HEAVY_DISCOUNT = 0.2; // >= 20% below baseline counts as "heavily discounted"

/**
 * The store's regular price for this item, from the ad's "was"/"reg." price, when it is believable: above the
 * sale price and no more than 10× it (beyond that the two numbers describe different packages).
 */
export function storeRegularCents(effectiveCents: number | null, originalCents: number | null): number | null {
  if (effectiveCents == null || effectiveCents <= 0 || originalCents == null) return null;
  return originalCents > effectiveCents && originalCents <= effectiveCents * 10 ? originalCents : null;
}

/** Meat, deli and frozen entrees print their total weight next to the count; canned and bottled goods print the size of ONE. */
export function weightIsTotalFor(canonical: { category: string; tags: string[] }, name: string): boolean {
  return canonical.category === "Meat & Seafood" || canonical.category === "Deli" || canonical.tags.includes("by_weight") || /\b(patt(?:y|ies)|burgers?|sausages?|brats?|links?|nuggets?|meatballs?|fillets?|cutlets?|wings?|tenders?)\b/i.test(name);
}

export function normalizeDeal(raw: RawDealInput): NormalizedDeal {
  raw = { ...raw, name: raw.name ?? "" };
  const price = parsePrice(raw);
  const nonFood = isLikelyNonFood(raw.name, raw.flippCategory);
  const match = nonFood ? null : matchCanonical(raw.name, { flippCategory: raw.flippCategory });
  const canonical = match?.item ?? null;
  const base: NormalizedDeal = {
    canonicalId: canonical?.id ?? null,
    canonical,
    matchConfidence: match?.confidence ?? 0,
    category: canonical?.category ?? (nonFood ? "Non-food" : "Other"),
    isFood: !nonFood,
    dealType: price.dealType,
    priceCents: price.effectiveCents,
    originalPriceCents: price.originalCents,
    historyRegularCents: null,
    qtyRequired: price.qtyRequired,
    packageQty: null,
    packageUnit: null,
    pricePerUnitMicros: null,
    discountPct: null,
    dealScore: 0,
    conditions: price.conditions,
    notes: [...price.notes],
    skip: price.skip,
  };
  if (!canonical) return base;

  const sizes = extractSizes(raw.name);
  let size = pickSize(sizes, canonical.baseUnit, canonical.gramsPerBaseUnit, { weightIsTotal: weightIsTotalFor(canonical, raw.name) });
  if (!size && raw.sizeText) {
    // The fine print can describe several products ("2 lb or Peanuts, 12 oz"): trust it a little less than the name.
    const fine = sizeFromFinePrint(raw.sizeText, canonical);
    if (fine) size = fine;
  }
  let sizeConfidence = size?.confidence ?? 0;
  if (price.perPound && canonical.baseUnit === "oz") {
    size = { qty: 16, unit: "oz", raw: "per lb", confidence: 1 };
    sizeConfidence = 1;
  } else if (price.perPound && canonical.baseUnit !== "oz") {
    // per-lb price for a count item (e.g. avocados): convert via grams/unit
    const perUnitOz = canonical.gramsPerBaseUnit / 28.3495;
    size = { qty: 16 / perUnitOz, unit: "ct", raw: "per lb", confidence: 0.7 };
    sizeConfidence = 0.7;
  }
  if (!size && unrecognizedSizeToken(raw.name)) {
    // The ad states a size in a unit we do not read: assuming the typical package would invent a unit price.
    base.notes.push("unit price unknown (size not recognized)");
    base.matchConfidence = round(match!.confidence * 0.3, 3);
    return base;
  }
  if (!size) {
    size = { qty: canonical.typicalPackageQty, unit: canonical.baseUnit, raw: "assumed", confidence: 0.45 };
    sizeConfidence = 0.45;
    base.notes.push("size assumed");
  }
  base.packageQty = round(size.qty, 3);
  base.packageUnit = size.unit;

  let effective = price.effectiveCents;
  if (effective == null && price.dealType === "percent_off" && price.percentOff != null) {
    // "% off" with no printed price: apply it to the store's own regular price when the ad gives one, else to the typical price.
    const regularCents = price.originalCents ?? canonical.baselinePricePerUnit * size.qty * 100;
    effective = Math.round(regularCents * (1 - price.percentOff));
    base.priceCents = effective;
  }
  if (effective == null || size.qty <= 0) return base;

  const perUnit = effective / 100 / size.qty; // dollars per base unit
  // Against the typical U.S. price: used to catch wrong matches and wrong sizes, whatever the store says.
  const typicalDiscount = 1 - perUnit / canonical.baselinePricePerUnit;
  // The discount we publish is against the store's own regular price when the ad prints one (same package,
  // so it does not depend on the size we parsed); otherwise against the typical price.
  const storeRegular = storeRegularCents(effective, price.originalCents);
  const discount = storeRegular != null ? 1 - effective / storeRegular : typicalDiscount;
  // If we had to assume the package size and the implied unit price is more than double the
  // baseline, the assumption is wrong (multipack, bulk bag, prepared dish). Keep the shelf price
  // but refuse to publish a unit price or discount we cannot stand behind.
  if (size.raw === "assumed" && typicalDiscount < -1) {
    base.notes.push("unit price unknown (package size not stated)");
    base.matchConfidence = round(match!.confidence * 0.3, 3);
    return base;
  }
  base.pricePerUnitMicros = Math.round(perUnit * 1_000_000);
  base.discountPct = round(Math.max(-3, Math.min(0.95, discount)), 4);

  let confidence = match!.confidence * (0.6 + 0.4 * sizeConfidence) * (0.7 + 0.3 * price.confidence);
  // Implausible unit prices indicate a mismatch (wrong product or size): penalize.
  if (typicalDiscount < -0.75) confidence *= 0.5;
  if (typicalDiscount > 0.85) confidence *= 0.6;
  base.matchConfidence = round(confidence, 3);
  base.dealScore = round(Math.max(0, base.discountPct) * base.matchConfidence, 4);
  return base;
}

/**
 * Measure a deal against the store's regular price learned from its own history (src/lib/prices/history.ts) when
 * the ad printed no regular price of its own. A printed price always wins. Returns a new object.
 */
export function applyLearnedRegular(n: NormalizedDeal, learnedPerUnitMicros: number | null): NormalizedDeal {
  if (learnedPerUnitMicros == null || n.priceCents == null || n.priceCents <= 0 || !n.packageQty || n.pricePerUnitMicros == null || n.discountPct == null) return n;
  if (storeRegularCents(n.priceCents, n.originalPriceCents) != null) return n;
  if (learnedPerUnitMicros <= n.pricePerUnitMicros) return n;
  // Same ratio as unit prices, applied to the package price, so it does not depend on the parsed size.
  const historyRegularCents = Math.round((n.priceCents * learnedPerUnitMicros) / n.pricePerUnitMicros);
  if (storeRegularCents(n.priceCents, historyRegularCents) == null) return n;
  const discountPct = round(Math.min(0.95, 1 - n.priceCents / historyRegularCents), 4);
  return { ...n, historyRegularCents, discountPct, dealScore: round(Math.max(0, discountPct) * n.matchConfidence, 4) };
}

/**
 * Package size from an ad's fine print. Money and dates are dropped first ("$20 savings valid 12/01/26"), and fine
 * print that names conflicting sizes in the product's unit ("2 lb or Peanuts, 12 oz") is not used at all.
 */
export function sizeFromFinePrint(text: string, canonical: Pick<CatalogItem, "baseUnit" | "gramsPerBaseUnit">) {
  const clean = text.replace(/\$\s*\d+(?:\.\d+)?/g, " ").replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ");
  const sizes = extractSizes(clean);
  const same = sizes.filter((x) => x.unit === canonical.baseUnit || (canonical.baseUnit !== "ct" && x.unit !== "ct"));
  if (same.length > 1) {
    const qs = same.map((x) => x.qty);
    if (Math.max(...qs) / Math.min(...qs) > 1.5) return null;
  }
  const fine = pickSize(sizes, canonical.baseUnit, canonical.gramsPerBaseUnit);
  return fine ? { ...fine, raw: `${fine.raw} (fine print)`, confidence: fine.confidence * 0.85 } : null;
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export { extractSizes, pickSize, parsePrice, matchCanonical, isLikelyNonFood };
