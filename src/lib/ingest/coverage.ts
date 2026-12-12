import { normalizeDeal, storeRegularCents, HEAVY_DISCOUNT } from "@/lib/normalize";
import { applyShelfRegular, indexShelf, type ShelfPrice } from "@/lib/prices/shelf";
import { resolveChain } from "./chains";
import type { RawCircular } from "./types";

export type ChainCoverage = {
  chain: string;
  source: string;
  items: number;
  food: number;
  matched: number;
  unitPriced: number;
  sizeKnown: number;
  withRegular: number;
  heavy: number;
};

export type CoverageReport = {
  zip: string;
  chains: number;
  items: number;
  food: number;
  matched: number;
  /** Matched food deals with a unit price (size known or safely assumed). */
  unitPriced: number;
  /** Matched food deals whose package size the ad states (name or fine print), not assumed. */
  sizeKnown: number;
  /** Matched food deals whose discount is measured against the store's own regular price. */
  withRegular: number;
  /** Matched food deals >= 20% below the baseline the planner uses. */
  heavy: number;
  matchedPct: number;
  regularPct: number;
  sizeKnownPct: number;
  byChain: ChainCoverage[];
};

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

/** Score raw circulars the way ingestion would (without learned history, which needs the database). */
export function coverageReport(zip: string, circulars: RawCircular[], shelfPrices: ShelfPrice[] = []): CoverageReport {
  const shelf = indexShelf(shelfPrices);
  const byChain = new Map<string, ChainCoverage>();
  for (const c of circulars) {
    const chain = resolveChain(c.chainLabel);
    const key = `${chain.slug}:${c.source}`;
    const row = byChain.get(key) ?? { chain: chain.name, source: c.source, items: 0, food: 0, matched: 0, unitPriced: 0, sizeKnown: 0, withRegular: 0, heavy: 0 };
    byChain.set(key, row);
    for (const item of c.items) {
      row.items++;
      const n = applyShelfRegular(normalizeDeal(item), chain.slug, shelf);
      if (n.skip || !n.isFood) continue;
      row.food++;
      if (!n.canonicalId) continue;
      row.matched++;
      if (n.pricePerUnitMicros != null) row.unitPriced++;
      if (n.packageQty != null && !n.notes.includes("size assumed")) row.sizeKnown++;
      if (storeRegularCents(n.priceCents, n.originalPriceCents) != null) row.withRegular++;
      if (n.discountPct != null && n.discountPct >= HEAVY_DISCOUNT) row.heavy++;
    }
  }
  const rows = [...byChain.values()].sort((a, b) => b.matched - a.matched);
  const sum = (k: keyof Omit<ChainCoverage, "chain" | "source">) => rows.reduce((s, r) => s + r[k], 0);
  const matched = sum("matched");
  const withRegular = sum("withRegular");
  return {
    zip,
    chains: new Set(rows.filter((r) => r.food > 0).map((r) => r.chain)).size,
    items: sum("items"),
    food: sum("food"),
    matched,
    unitPriced: sum("unitPriced"),
    sizeKnown: sum("sizeKnown"),
    withRegular,
    heavy: sum("heavy"),
    matchedPct: pct(matched, sum("food")),
    regularPct: pct(withRegular, matched),
    sizeKnownPct: pct(sum("sizeKnown"), matched),
    byChain: rows,
  };
}

export function formatCoverage(r: CoverageReport): string {
  const lines = [
    `ZIP ${r.zip}: ${r.chains} chains, ${r.items} items, ${r.food} food, ${r.matched} matched (${r.matchedPct}%), ${r.withRegular} with store regular price (${r.regularPct}% of matched), ${r.sizeKnown} with stated size (${r.sizeKnownPct}%), ${r.heavy} heavy deals`,
    ...r.byChain.map((c) => `   ${c.chain.padEnd(28)} ${c.source.padEnd(6)} items ${String(c.items).padStart(4)}  food ${String(c.food).padStart(4)}  matched ${String(c.matched).padStart(4)}  regular ${String(c.withRegular).padStart(4)}  heavy ${String(c.heavy).padStart(4)}`),
  ];
  return lines.join("\n");
}
