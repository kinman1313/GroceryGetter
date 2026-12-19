import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { fetchBls } from "./bls";
import { fetchUsda } from "./usda";
import { blsAreasFor } from "./regions";
import type { Benchmark, BenchmarkRow } from "./types";

const DAY = 86400000;
/** Re-pull a source at most this often (BLS publishes monthly, USDA weekly). */
export const REFRESH_EVERY_MS = { bls: 7 * DAY, usda: 6 * DAY } as const;
/** Benchmarks older than this are ignored: a BLS month arrives about six weeks late, so 7 months keeps a cushion. */
export const MAX_AGE_DAYS = { bls: 210, usda: 21 } as const;

export async function upsertBenchmarks(rows: BenchmarkRow[]): Promise<number> {
  if (!rows.length) return 0;
  const db = await getDb();
  const ex = (col: string) => sql.raw(`excluded.${col}`);
  for (let i = 0; i < rows.length; i += 50) {
    await db.insert(schema.benchmarkPrices).values(rows.slice(i, i + 50).map((r) => ({ id: newId(), ...r }))).onConflictDoUpdate({
      target: [schema.benchmarkPrices.source, schema.benchmarkPrices.seriesId, schema.benchmarkPrices.region, schema.benchmarkPrices.period],
      set: { canonicalId: ex("canonical_id"), kind: ex("kind"), pricePerUnitMicros: ex("price_per_unit_micros"), rawPrice: ex("raw_price"), rawUnit: ex("raw_unit"), rawItem: ex("raw_item"), sampleSize: ex("sample_size"), fetchedAt: ex("fetched_at") },
    });
  }
  return rows.length;
}

async function lastFetched(source: "bls" | "usda"): Promise<number | null> {
  const db = await getDb();
  const [r] = await db.select({ t: sql<number | null>`max(${schema.benchmarkPrices.fetchedAt})` }).from(schema.benchmarkPrices).where(eq(schema.benchmarkPrices.source, source));
  return r?.t != null ? Number(r.t) : null;
}

export type RefreshResult = { source: "bls" | "usda"; status: "skipped" | "fresh" | "ok" | "failed"; rows: number; log: string[] };

/**
 * Pull the benchmark sources that are switched on and due. `force` ignores the schedule; `sources` limits the run;
 * `dryRun` fetches and parses but stores nothing. A source with no API key or switched off is skipped, never an error.
 */
export async function refreshBenchmarks(opts: { sources?: ("bls" | "usda")[]; force?: boolean; dryRun?: boolean; now?: number } = {}): Promise<RefreshResult[]> {
  const now = opts.now ?? Date.now();
  const want = opts.sources ?? ["bls", "usda"];
  const out: RefreshResult[] = [];
  for (const source of want) {
    const enabled = source === "bls" ? env.benchmarks.blsEnabled : env.benchmarks.usdaEnabled;
    // The CLI may force a source that is not switched on for the app, as long as its key is present.
    const key = source === "bls" ? env.benchmarks.blsApiKey : env.benchmarks.usdaApiKey;
    if (!key || (!enabled && !opts.force)) { out.push({ source, status: "skipped", rows: 0, log: [key ? `${source}: switched off` : `${source}: no API key`] }); continue; }
    if (!opts.force) {
      const last = await lastFetched(source);
      if (last != null && now - last < REFRESH_EVERY_MS[source]) { out.push({ source, status: "fresh", rows: 0, log: [] }); continue; }
    }
    try {
      const got = source === "bls" ? await fetchBls(key, new Date(now)).then((r) => ({ rows: r.rows, log: [`BLS: ${r.rows.length} series with data`, ...r.messages.slice(0, 5)] })) : await fetchUsda(env.benchmarks.usdaReports, key);
      const stored = opts.dryRun ? 0 : await upsertBenchmarks(got.rows);
      out.push({ source, status: "ok", rows: opts.dryRun ? got.rows.length : stored, log: got.log });
    } catch (e) {
      out.push({ source, status: "failed", rows: 0, log: [(e as Error).message] });
    }
  }
  return out;
}

/** For the daily cron: does nothing unless a source is switched on and due. */
export async function refreshBenchmarksIfDue(): Promise<RefreshResult[] | null> {
  if (!env.benchmarks.blsEnabled && !env.benchmarks.usdaEnabled) return null;
  return refreshBenchmarks();
}

const ageDays = (period: string, now: number) => {
  // "2026-10" is the month, dated from its last day; "2026-12-12" is a week ending that day.
  const iso = /^\d{4}-\d{2}$/.test(period) ? new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)), 0)).getTime() : Date.parse(`${period}T00:00:00Z`);
  return Number.isFinite(iso) ? (now - iso) / DAY : Infinity;
};

/**
 * The BLS typical price per product for a shopper in `state`: the census region's latest month when it has one,
 * else the U.S. average. Months older than MAX_AGE_DAYS are ignored.
 */
export async function typicalBenchmarks(state: string | null | undefined, canonicalIds?: string[], now = Date.now()): Promise<Map<string, Benchmark>> {
  const db = await getDb();
  const areas = blsAreasFor(state);
  const where = [eq(schema.benchmarkPrices.source, "bls"), inArray(schema.benchmarkPrices.region, areas)];
  if (canonicalIds?.length) where.push(inArray(schema.benchmarkPrices.canonicalId, [...new Set(canonicalIds)]));
  const rows = await db.select().from(schema.benchmarkPrices).where(and(...where)).orderBy(desc(schema.benchmarkPrices.period));
  const out = new Map<string, Benchmark>();
  for (const area of areas) {
    for (const r of rows) {
      if (r.region !== area || out.has(r.canonicalId) || ageDays(r.period, now) > MAX_AGE_DAYS.bls) continue;
      out.set(r.canonicalId, { micros: r.pricePerUnitMicros, source: "BLS", region: r.region, period: r.period });
    }
  }
  return out;
}

/** USDA's latest national average advertised (sale) price per product, from the last three weeks. */
export async function saleBenchmarks(canonicalIds?: string[], now = Date.now()): Promise<Map<string, Benchmark>> {
  const db = await getDb();
  const where = [eq(schema.benchmarkPrices.source, "usda")];
  if (canonicalIds?.length) where.push(inArray(schema.benchmarkPrices.canonicalId, [...new Set(canonicalIds)]));
  const rows = await db.select().from(schema.benchmarkPrices).where(and(...where)).orderBy(desc(schema.benchmarkPrices.period));
  const out = new Map<string, Benchmark>();
  const latest = new Map<string, string>();
  const acc = new Map<string, { sum: number; w: number }>();
  for (const r of rows) {
    if (ageDays(r.period, now) > MAX_AGE_DAYS.usda) continue;
    const week = latest.get(r.canonicalId) ?? r.period;
    if (week !== r.period) continue; // only the newest week per product
    latest.set(r.canonicalId, week);
    const a = acc.get(r.canonicalId) ?? { sum: 0, w: 0 };
    const w = Math.max(1, r.sampleSize ?? 1);
    a.sum += r.pricePerUnitMicros * w;
    a.w += w;
    acc.set(r.canonicalId, a);
  }
  for (const [id, a] of acc) out.set(id, { micros: Math.round(a.sum / a.w), source: "USDA", region: "national", period: latest.get(id)! });
  return out;
}

/** What the admin console shows: per source, how many rows and products, the newest period and when it was pulled. */
export async function benchmarkStats() {
  const db = await getDb();
  const rows = await db.select({ source: schema.benchmarkPrices.source, n: sql<number>`count(*)`, products: sql<number>`count(distinct ${schema.benchmarkPrices.canonicalId})`, latest: sql<string | null>`max(${schema.benchmarkPrices.period})`, fetchedAt: sql<number | null>`max(${schema.benchmarkPrices.fetchedAt})` }).from(schema.benchmarkPrices).groupBy(schema.benchmarkPrices.source);
  const by = Object.fromEntries(rows.map((r) => [r.source, { rows: Number(r.n), products: Number(r.products), latestPeriod: r.latest, fetchedAt: r.fetchedAt != null ? Number(r.fetchedAt) : null }]));
  const b = env.benchmarks;
  return {
    bls: { collecting: b.blsEnabled, ...(by.bls ?? { rows: 0, products: 0, latestPeriod: null, fetchedAt: null }) },
    usda: { collecting: b.usdaEnabled, ...(by.usda ?? { rows: 0, products: 0, latestPeriod: null, fetchedAt: null }) },
    usingTypical: b.useTypical,
    usingSale: b.useSale,
  };
}
