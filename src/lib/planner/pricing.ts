import { HEAVY_DISCOUNT } from "@/lib/normalize";
import type { Offer, PlanCatalog, PlanDeal, PlanSponsorship, PlanStore, PriceIndex } from "./types";

export const MIN_DEAL_CONFIDENCE = 0.5;

/** Best usable deal per (chain, canonical) — lowest unit price among confident, live deals. */
export function bestDealsByChain(deals: PlanDeal[]): Map<string, Map<string, PlanDeal>> {
  const out = new Map<string, Map<string, PlanDeal>>();
  for (const d of deals) {
    if (d.status === "dead" || d.matchConfidence < MIN_DEAL_CONFIDENCE || d.pricePerUnitMicros == null || d.pricePerUnitMicros <= 0) continue;
    if (d.discountPct <= 0) continue; // not cheaper than typical shelf price: no reason to route around it
    let m = out.get(d.chainSlug);
    if (!m) out.set(d.chainSlug, (m = new Map()));
    const prev = m.get(d.canonicalId);
    // Suspect (community-flagged) deals lose to clean ones unless dramatically cheaper.
    const score = (x: PlanDeal) => x.pricePerUnitMicros * (x.status === "suspect" ? 1.15 : 1);
    if (!prev || score(d) < score(prev)) m.set(d.canonicalId, d);
  }
  return out;
}

/** Price index for a given set of stores: per canonical, the cheapest offer (deal at one of the stores, else baseline). */
export function buildPriceIndex(catalog: PlanCatalog, stores: PlanStore[], byChain: Map<string, Map<string, PlanDeal>>, sponsorships: PlanSponsorship[]): PriceIndex {
  const idx: PriceIndex = {};
  const storeByChain = new Map<string, PlanStore>();
  for (const s of stores) {
    const prev = storeByChain.get(s.chainSlug);
    if (!prev || s.distanceMiles < prev.distanceMiles) storeByChain.set(s.chainSlug, s);
  }
  const sponsorByCanon = new Map(sponsorships.map((s) => [s.canonicalId, s]));
  for (const item of Object.values(catalog)) {
    let best: Offer = { pricePerUnitMicros: item.baselinePricePerUnitMicros, deal: null, store: null, isDeal: false, sponsored: null };
    for (const [chain, store] of storeByChain) {
      const d = byChain.get(chain)?.get(item.id);
      if (d && d.pricePerUnitMicros < best.pricePerUnitMicros) best = { pricePerUnitMicros: d.pricePerUnitMicros, deal: d, store, isDeal: d.discountPct >= HEAVY_DISCOUNT, sponsored: null };
    }
    const sp = sponsorByCanon.get(item.id);
    // Sponsored products only get a boost when they are within price parity of the alternative (never pay more for an ad).
    if (sp && best.pricePerUnitMicros <= item.baselinePricePerUnitMicros * (1 + sp.maxPricePremiumPct)) best = { ...best, sponsored: sp };
    idx[item.id] = best;
  }
  return idx;
}

/** Rank chains by how much shoppable deal value they carry, discounted by distance. */
export function rankChains(stores: PlanStore[], byChain: Map<string, Map<string, PlanDeal>>): { chainSlug: string; store: PlanStore; dealValue: number }[] {
  const nearest = new Map<string, PlanStore>();
  for (const s of stores) {
    const prev = nearest.get(s.chainSlug);
    if (!prev || s.distanceMiles < prev.distanceMiles) nearest.set(s.chainSlug, s);
  }
  const out: { chainSlug: string; store: PlanStore; dealValue: number }[] = [];
  for (const [chainSlug, store] of nearest) {
    const deals = byChain.get(chainSlug);
    if (!deals || deals.size === 0) continue;
    let value = 0;
    for (const d of deals.values()) value += Math.max(0, d.discountPct) * (d.status === "suspect" ? 0.5 : 1);
    out.push({ chainSlug, store, dealValue: value / (1 + store.distanceMiles / 10) });
  }
  return out.sort((a, b) => b.dealValue - a.dealValue);
}

export function* storeSubsets<T>(items: T[], maxSize: number): Generator<T[]> {
  const n = items.length;
  for (let size = 1; size <= Math.min(maxSize, n); size++) {
    const idx = Array.from({ length: size }, (_, i) => i);
    while (true) {
      yield idx.map((i) => items[i]);
      let k = size - 1;
      while (k >= 0 && idx[k] === n - size + k) k--;
      if (k < 0) break;
      idx[k]++;
      for (let j = k + 1; j < size; j++) idx[j] = idx[j - 1] + 1;
    }
  }
}
