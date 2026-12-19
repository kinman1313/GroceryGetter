import { storeRegularCents, type NormalizedDeal } from "@/lib/normalize";
import type { PlanCatalog } from "@/lib/planner/types";
import type { Benchmark } from "./types";

/**
 * A benchmark is used only when it lands within this band of our catalog's typical price. Outside it, the likelier
 * story is a unit or product mismatch (a per-pound figure read per ounce, a different cut), and the catalog price stays.
 */
export const BENCHMARK_BAND = { min: 0.5, max: 2 } as const;

export function benchmarkPlausible(benchmarkMicros: number, baselineMicros: number): boolean {
  if (!(benchmarkMicros > 0)) return false;
  if (!(baselineMicros > 0)) return true;
  const r = benchmarkMicros / baselineMicros;
  return r >= BENCHMARK_BAND.min && r <= BENCHMARK_BAND.max;
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Re-measure a deal against a government typical price, but only where the typical price is what the savings rest on:
 * the ad printed no believable regular price and the store's own history gave none. A store's own price always wins.
 * Returns the same object when nothing changes.
 */
export function applyBenchmarkTypical(n: NormalizedDeal, typical: Benchmark | null | undefined): NormalizedDeal {
  if (!typical || !n.canonical || n.priceCents == null || n.priceCents <= 0 || n.pricePerUnitMicros == null || n.discountPct == null) return n;
  if (storeRegularCents(n.priceCents, n.originalPriceCents) != null) return n;
  if (n.historyRegularCents != null) return n;
  const baselineMicros = Math.round(n.canonical.baselinePricePerUnit * 1_000_000);
  if (!benchmarkPlausible(typical.micros, baselineMicros)) return n;
  const discountPct = round4(Math.max(-3, Math.min(0.95, 1 - n.pricePerUnitMicros / typical.micros)));
  return {
    ...n,
    discountPct,
    dealScore: round4(Math.max(0, discountPct) * n.matchConfidence),
    notes: [...n.notes, `typical ${(typical.micros / 1e6).toFixed(4)}/unit (${typical.source} ${typical.region} ${typical.period})`],
  };
}

/**
 * The planner's catalog with each product's typical price replaced by its benchmark, where one exists and is
 * plausible. Non-sale ingredients are priced at this number and savings fall back to it, so it moves both.
 */
export function catalogWithBenchmarks(catalog: PlanCatalog, typical: Map<string, Benchmark>): PlanCatalog {
  if (!typical.size) return catalog;
  const out: PlanCatalog = {};
  for (const [id, item] of Object.entries(catalog)) {
    const b = typical.get(id);
    out[id] = b && benchmarkPlausible(b.micros, item.baselinePricePerUnitMicros) ? { ...item, baselinePricePerUnitMicros: b.micros } : item;
  }
  return out;
}
