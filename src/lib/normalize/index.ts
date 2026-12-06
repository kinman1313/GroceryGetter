import type { CatalogItem } from "@/data/catalog";
import { extractSizes, pickSize } from "./units";
import { parsePrice, type RawPriceInput } from "./price";
import { matchCanonical, isLikelyNonFood } from "./match";
import type { DealConditions, DealType } from "@/db/schema";

export type RawDealInput = RawPriceInput & {
  name: string;
  flippCategory?: string | null;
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
  let size = pickSize(sizes, canonical.baseUnit, canonical.gramsPerBaseUnit);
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
  if (!size) {
    size = { qty: canonical.typicalPackageQty, unit: canonical.baseUnit, raw: "assumed", confidence: 0.45 };
    sizeConfidence = 0.45;
    base.notes.push("size assumed");
  }
  base.packageQty = round(size.qty, 3);
  base.packageUnit = size.unit;

  let effective = price.effectiveCents;
  if (effective == null && price.dealType === "percent_off" && price.percentOff != null) {
    // Estimate from baseline for "% off" items with no printed price.
    const baselineCents = canonical.baselinePricePerUnit * size.qty * 100;
    effective = Math.round(baselineCents * (1 - price.percentOff));
    base.priceCents = effective;
  }
  if (effective == null || size.qty <= 0) return base;

  const perUnit = effective / 100 / size.qty; // dollars per base unit
  const discount = 1 - perUnit / canonical.baselinePricePerUnit;
  // If we had to assume the package size and the implied unit price is more than double the
  // baseline, the assumption is wrong (multipack, bulk bag, prepared dish). Keep the shelf price
  // but refuse to publish a unit price or discount we cannot stand behind.
  if (size.raw === "assumed" && discount < -1) {
    base.notes.push("unit price unknown (package size not stated)");
    base.matchConfidence = round(match!.confidence * 0.3, 3);
    return base;
  }
  base.pricePerUnitMicros = Math.round(perUnit * 1_000_000);
  base.discountPct = round(Math.max(-3, Math.min(0.95, discount)), 4);

  let confidence = match!.confidence * (0.6 + 0.4 * sizeConfidence) * (0.7 + 0.3 * price.confidence);
  // Implausible unit prices indicate a mismatch (wrong product or size): penalize.
  if (discount < -0.75) confidence *= 0.5;
  if (discount > 0.85) confidence *= 0.6;
  base.matchConfidence = round(confidence, 3);
  base.dealScore = round(Math.max(0, base.discountPct) * base.matchConfidence, 4);
  return base;
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export { extractSizes, pickSize, parsePrice, matchCanonical, isLikelyNonFood };
