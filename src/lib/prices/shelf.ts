/**
 * Shelf prices: a store's own posted regular price for a product right now (today only from the Kroger Products API,
 * which returns `price.regular` for every product at a store, on sale or not).
 *
 * Weekly ads rarely print a regular price, so a deal in a Kroger-family ad is otherwise measured against a typical US
 * price ("~"). When the same chain's shelf price for the same product in a comparable size is known, the deal is
 * measured against that instead: the store's own regular price, the same basis as a "was" price printed in the ad.
 *
 * Pure: no database or network.
 */
import { normalizeDeal, storeRegularCents, type NormalizedDeal } from "@/lib/normalize";
import { SIZE_BAND } from "./history";

export type ShelfPrice = {
  chainSlug: string;
  canonicalId: string;
  /** Regular (non-sale) $ per base unit × 1e6. */
  regularPerUnitMicros: number;
  packageQty: number;
  packageUnit: string;
};

/** Turn one shelf listing (name with size, regular package price) into a ShelfPrice, or null when it is not usable. */
export function shelfPriceFrom(chainSlug: string, name: string, regularDollars: number | null | undefined, soldByWeight = false): ShelfPrice | null {
  if (!regularDollars || regularDollars <= 0) return null;
  const n = normalizeDeal({ name, currentPrice: regularDollars, postPriceText: soldByWeight ? "/lb" : null });
  // Only listings matched with confidence and with a size the listing states: an assumed size gives an unusable unit price.
  if (!n.canonicalId || n.matchConfidence < 0.5 || n.pricePerUnitMicros == null || !n.packageQty || !n.packageUnit) return null;
  if (n.notes.includes("size assumed")) return null;
  return { chainSlug, canonicalId: n.canonicalId, regularPerUnitMicros: n.pricePerUnitMicros, packageQty: n.packageQty, packageUnit: n.packageUnit };
}

/** Index shelf prices by chain and product. */
export function indexShelf(prices: ShelfPrice[]): Map<string, ShelfPrice[]> {
  const out = new Map<string, ShelfPrice[]>();
  for (const p of prices) {
    const key = `${p.chainSlug}:${p.canonicalId}`;
    const list = out.get(key) ?? [];
    list.push(p);
    out.set(key, list);
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Measure a deal against its chain's shelf price for the same product in a comparable size (within SIZE_BAND).
 * A price printed in the ad always wins, and a size we had to assume is never compared. Returns a new object.
 */
export function applyShelfRegular(n: NormalizedDeal, chainSlug: string, shelf: Map<string, ShelfPrice[]>): NormalizedDeal {
  if (!n.canonicalId || n.priceCents == null || n.priceCents <= 0 || n.pricePerUnitMicros == null || !n.packageQty || n.discountPct == null) return n;
  if (n.notes.includes("size assumed")) return n;
  if (storeRegularCents(n.priceCents, n.originalPriceCents) != null) return n;
  const candidates = (shelf.get(`${chainSlug}:${n.canonicalId}`) ?? []).filter((p) => {
    if (p.packageUnit !== n.packageUnit) return false;
    const r = p.packageQty / n.packageQty!;
    return r <= SIZE_BAND && r >= 1 / SIZE_BAND;
  });
  if (!candidates.length) return n;
  const micros = median(candidates.map((p) => p.regularPerUnitMicros));
  if (micros <= n.pricePerUnitMicros) return n;
  const regularCents = Math.round((n.priceCents * micros) / n.pricePerUnitMicros);
  if (storeRegularCents(n.priceCents, regularCents) == null) return n;
  const discountPct = Math.round(Math.min(0.95, 1 - n.priceCents / regularCents) * 10000) / 10000;
  return {
    ...n,
    originalPriceCents: regularCents,
    discountPct,
    dealScore: Math.round(Math.max(0, discountPct) * n.matchConfidence * 10000) / 10000,
    notes: [...n.notes, `regular ${(regularCents / 100).toFixed(2)} (store shelf price)`],
  };
}
