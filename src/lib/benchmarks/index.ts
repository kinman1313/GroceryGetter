import { env } from "@/lib/env";
import { CATALOG_BY_ID } from "@/data/catalog";
import { geocodeZip } from "@/lib/ingest/geocode";
import type { PlanCatalog } from "@/lib/planner/types";
import { benchmarkPlausible, catalogWithBenchmarks } from "./apply";
import { saleBenchmarks, typicalBenchmarks } from "./store";
import type { Benchmark } from "./types";

export * from "./types";
export { applyBenchmarkTypical, catalogWithBenchmarks, benchmarkPlausible, BENCHMARK_BAND } from "./apply";
export { refreshBenchmarks, refreshBenchmarksIfDue, benchmarkStats, typicalBenchmarks, saleBenchmarks } from "./store";

/**
 * Entry points the rest of the app calls. Each one returns the app's normal behavior (an empty map, the catalog as
 * given) unless its BENCHMARK_* switch is on, so turning a switch off undoes it on the next request or ingest.
 */

/** BLS typical prices for an ingest or a plan, when BENCHMARK_TYPICAL_PRICES is on. */
export async function typicalIfEnabled(state: string | null | undefined, canonicalIds?: string[]): Promise<Map<string, Benchmark>> {
  if (!env.benchmarks.useTypical) return new Map();
  try {
    return await typicalBenchmarks(state, canonicalIds);
  } catch (e) {
    console.error("[benchmarks] typical lookup failed; using catalog prices:", (e as Error).message);
    return new Map();
  }
}

/** The planner's catalog for a ZIP: typical prices from BLS where switched on and available, else unchanged. */
export async function catalogForZip(catalog: PlanCatalog, zip: string): Promise<PlanCatalog> {
  if (!env.benchmarks.useTypical) return catalog;
  try {
    const { state } = await geocodeZip(zip);
    return catalogWithBenchmarks(catalog, await typicalIfEnabled(state));
  } catch (e) {
    // A plan is never blocked by a benchmark lookup: it falls back to the catalog's typical prices.
    console.error("[benchmarks] could not price the catalog for", zip, "-", (e as Error).message);
    return catalog;
  }
}

export type DealBenchmarks = { typical: Benchmark | null; sale: Benchmark | null };

/** Per product: the typical (BLS) and advertised (USDA) benchmarks to show beside deals, each only if switched on. */
export async function dealBenchmarks(canonicalIds: string[], state: string | null | undefined): Promise<Map<string, DealBenchmarks>> {
  const out = new Map<string, DealBenchmarks>();
  if (!canonicalIds.length || (!env.benchmarks.useTypical && !env.benchmarks.useSale)) return out;
  try {
    const [typical, sale] = await Promise.all([
      env.benchmarks.useTypical ? typicalBenchmarks(state, canonicalIds) : Promise.resolve(new Map<string, Benchmark>()),
      env.benchmarks.useSale ? saleBenchmarks(canonicalIds) : Promise.resolve(new Map<string, Benchmark>()),
    ]);
    for (const id of new Set(canonicalIds)) {
      // Show a typical price only where it is the one savings are measured against (see catalogWithBenchmarks).
      const baseline = CATALOG_BY_ID[id] ? Math.round(CATALOG_BY_ID[id].baselinePricePerUnit * 1_000_000) : 0;
      const bt = typical.get(id);
      const t = bt && benchmarkPlausible(bt.micros, baseline) ? bt : null;
      const s = sale.get(id) ?? null;
      if (t || s) out.set(id, { typical: t, sale: s });
    }
  } catch (e) {
    console.error("[benchmarks] deal lookup failed; showing deals without benchmarks:", (e as Error).message);
  }
  return out;
}
