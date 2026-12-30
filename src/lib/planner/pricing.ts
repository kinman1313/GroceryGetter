import { HEAVY_DISCOUNT, storeRegularCents } from "@/lib/normalize";
import { dealNameFitsProduct } from "@/lib/normalize/match";
import type { Offer, PlanCatalog, PlanDeal, PlanSponsorship, PlanStore, PriceIndex, RetailBasis } from "./types";

/**
 * A "regular price" more than this many times our typical unit price is almost always a mislabeled or mismatched ad
 * (a multipack's or case's price on a single bag, a per-pound price read as per-package). Savings measured against it would be inflated,
 * so we fall back to a believable regular price rather than overstate.
 */
export const MAX_REGULAR_VS_TYPICAL = 3;
export function regularIsPlausible(regularPerUnitMicros: number, baselinePerUnitMicros: number): boolean {
  return !(baselinePerUnitMicros > 0) || regularPerUnitMicros <= baselinePerUnitMicros * MAX_REGULAR_VS_TYPICAL;
}

/**
 * The regular (non-sale) unit price that savings are measured against: the store's own regular price when its
 * ad printed one; else the regular price learned from the store's own past prices; else our typical U.S. price. Sample (demo) ads never count as the store's.
 */
export function regularUnitPrice(item: { baselinePricePerUnitMicros: number }, deal: PlanDeal | null): { micros: number; basis: RetailBasis } {
  // An everyday price IS the store's regular price: nothing is saved by buying it, however it compares with typical.
  if (deal?.everyday && deal.source !== "demo" && deal.pricePerUnitMicros > 0) return { micros: deal.pricePerUnitMicros, basis: "store" };
  if (deal && deal.source !== "demo" && deal.priceCents != null && deal.priceCents > 0) {
    const reg = storeRegularCents(deal.priceCents, deal.originalPriceCents ?? null);
    if (reg != null) {
      const micros = Math.round((deal.pricePerUnitMicros * reg) / deal.priceCents);
      if (regularIsPlausible(micros, item.baselinePricePerUnitMicros)) return { micros, basis: "store" };
    }
    const learned = storeRegularCents(deal.priceCents, deal.historyRegularCents ?? null);
    if (learned != null) {
      const micros = Math.round((deal.pricePerUnitMicros * learned) / deal.priceCents);
      if (regularIsPlausible(micros, item.baselinePricePerUnitMicros)) return { micros, basis: "history" };
    }
  }
  return { micros: item.baselinePricePerUnitMicros, basis: "typical" };
}

/** Whether a deal is for the sponsor's own product: its ad text names the brand as a whole word. */
export function dealIsBrand(deal: PlanDeal | null, brand: string): boolean {
  const b = brand.trim().toLowerCase();
  if (!deal || !b) return false;
  const escaped = b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(deal.rawName.toLowerCase());
}

export const MIN_DEAL_CONFIDENCE = 0.5;

/**
 * Sources whose rows are the store's own current price for anyone who walks in (or orders), sale or not, rather than a
 * selection of advertised items. Only these can price an item above our typical price (see buildPriceIndex).
 */
const POSTED_PRICE_SOURCES = new Set(["walmart"]);
export const isPostedPrice = (d: Pick<PlanDeal, "source">) => POSTED_PRICE_SOURCES.has(d.source);

/** Whether an offer counts as a deal: a sale at least HEAVY_DISCOUNT below its regular price. An everyday price never does. */
export const offerIsDeal = (d: PlanDeal) => !d.everyday && d.discountPct >= HEAVY_DISCOUNT;

/**
 * Best usable deal per (chain, canonical) — lowest unit price among confident, live deals. On an exact price tie,
 * a sponsor's own product wins (the shopper pays the same either way).
 */
export function bestDealsByChain(deals: PlanDeal[], sponsorships: PlanSponsorship[] = []): Map<string, Map<string, PlanDeal>> {
  const brandByCanon = new Map(sponsorships.map((s) => [s.canonicalId, s.brand]));
  const out = new Map<string, Map<string, PlanDeal>>();
  for (const d of deals) {
    if (d.status === "dead" || d.matchConfidence < MIN_DEAL_CONFIDENCE || d.pricePerUnitMicros == null || d.pricePerUnitMicros <= 0) continue;
    // Not cheaper than typical: no reason to route around an ad for it. A store's posted price is kept anyway, since it
    // is what a shopper who only goes there pays (buildPriceIndex decides when it applies).
    if (d.discountPct <= 0 && !isPostedPrice(d)) continue;
    // Never price a recipe's beef with an ad for pork: rows matched before the species guard existed can still carry a wrong product.
    if (!dealNameFitsProduct(d.rawName, d.canonicalId)) continue;
    let m = out.get(d.chainSlug);
    if (!m) out.set(d.chainSlug, (m = new Map()));
    const prev = m.get(d.canonicalId);
    // Suspect (community-flagged) deals lose to clean ones unless dramatically cheaper.
    const score = (x: PlanDeal) => x.pricePerUnitMicros * (x.status === "suspect" ? 1.15 : 1);
    const brand = brandByCanon.get(d.canonicalId);
    const tieToSponsor = prev != null && score(d) === score(prev) && brand != null && dealIsBrand(d, brand) && !dealIsBrand(prev, brand);
    if (!prev || score(d) < score(prev) || tieToSponsor) m.set(d.canonicalId, d);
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
    let posted: Offer | null = null;
    let postedChains = 0;
    for (const [chain, store] of storeByChain) {
      const d = byChain.get(chain)?.get(item.id);
      const sp = sponsorByCanon.get(item.id);
      const tieToSponsor = d != null && best.deal != null && d.pricePerUnitMicros === best.pricePerUnitMicros && sp != null && dealIsBrand(d, sp.brand) && !dealIsBrand(best.deal, sp.brand);
      if (d && (d.pricePerUnitMicros < best.pricePerUnitMicros || tieToSponsor)) best = { pricePerUnitMicros: d.pricePerUnitMicros, deal: d, store, isDeal: offerIsDeal(d), sponsored: null };
      if (d && isPostedPrice(d)) {
        postedChains++;
        if (!posted || d.pricePerUnitMicros < posted.pricePerUnitMicros) posted = { pricePerUnitMicros: d.pricePerUnitMicros, deal: d, store, isDeal: offerIsDeal(d), sponsored: null };
      }
    }
    // When every store on this trip posts its current price for the item (a Walmart-only shopper), that price is what
    // the shopper pays, even above our typical price: pricing it at typical would understate the bill.
    if (!best.deal && posted && postedChains === storeByChain.size) best = posted;
    const sp = sponsorByCanon.get(item.id);
    // Strict price parity: a sponsor is shown only when the cheapest offer on the list IS the sponsor's own product,
    // so a shopper never pays a cent more because of an ad.
    if (sp && best.deal && dealIsBrand(best.deal, sp.brand)) best = { ...best, sponsored: sp };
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
