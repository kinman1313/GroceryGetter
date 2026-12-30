import { and, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { after } from "next/server";
import { getDb, schema } from "@/db";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { applyLearnedRegular, normalizeDeal, type NormalizedDeal } from "@/lib/normalize";
import { learnRegularPrice } from "@/lib/prices/history";
import { loadHistory, recordObservations, rejectObservations, weekKeyOf } from "@/lib/prices/store";
import { geocodeZip, type GeoPoint } from "./geocode";
import { discoverOsmStores, discoverChainStores, ensureChainStoreNear, storesNear } from "./stores";
import { resolveChain } from "./chains";
import { enrichFlippSizes, fetchFlippCirculars } from "./flipp";
import { buildDemoCirculars } from "./demo";
import { fetchKroger } from "./kroger";
import { fetchWalmart, saveWalmartStores } from "./walmart";
import { applyShelfRegular, indexShelf, type ShelfPrice } from "@/lib/prices/shelf";
import { applyBenchmarkTypical, typicalIfEnabled, type Benchmark } from "@/lib/benchmarks";
import type { Logger, RawCircular } from "./types";

export type IngestSource = "flipp" | "demo" | "kroger" | "walmart";
export type IngestTrigger = "cron" | "manual" | "lazy" | "cli" | "upload";

export type IngestionResult = {
  runId: string;
  zip: string;
  status: "success" | "partial" | "failed";
  circularsSeen: number;
  itemsSeen: number;
  dealsUpserted: number;
  matched: number;
  error: string | null;
  log: string[];
  center: GeoPoint | null;
};

const FRESH_MS = 20 * 3600 * 1000; // re-pull a ZIP at most every ~20h unless forced
const locks = new Map<string, Promise<IngestionResult>>();

function defaultSources(): IngestSource[] {
  const mode = env.dealSourceMode;
  const s: IngestSource[] = mode === "demo" ? ["demo"] : mode === "live" ? ["flipp"] : ["flipp", "demo"];
  // Kroger first: its shelf prices give the Kroger-family weekly ads that follow a real regular price.
  if (env.kroger.enabled && mode !== "demo") s.unshift("kroger");
  // Walmart is not on Flipp: its prices come only from the Walmart affiliate API.
  if (env.walmartApi.enabled && mode !== "demo") s.push("walmart");
  return s;
}

/**
 * Kroger always runs first, whatever order the caller listed: its shelf prices are what the
 * Kroger-family weekly ads (Flipp) are measured against, so they must be loaded before those ads are saved.
 */
export function orderSources(sources: IngestSource[]): IngestSource[] {
  const rank: Record<IngestSource, number> = { kroger: 0, flipp: 1, walmart: 2, demo: 3 };
  return [...new Set(sources)].sort((a, b) => rank[a] - rank[b]);
}

/** Full ingestion for a ZIP: geocode → discover stores → pull circulars → normalize → upsert. */
export async function runIngestion(opts: { zip: string; trigger: IngestTrigger; sources?: IngestSource[]; radiusMiles?: number; onLog?: Logger; force?: boolean }): Promise<IngestionResult> {
  const key = opts.zip;
  const existing = locks.get(key);
  if (existing) return existing;
  const p = runIngestionInner(opts).finally(() => locks.delete(key));
  locks.set(key, p);
  return p;
}

async function runIngestionInner(opts: { zip: string; trigger: IngestTrigger; sources?: IngestSource[]; radiusMiles?: number; onLog?: Logger }): Promise<IngestionResult> {
  const db = await getDb();
  const log: string[] = [];
  const logger: Logger = (m) => { log.push(`${new Date().toISOString().slice(11, 19)} ${m}`); opts.onLog?.(m); };
  // Sample circulars are never written where they could reach real shoppers (see env.demoDealsAllowed).
  const sources = orderSources(opts.sources?.length ? opts.sources : defaultSources()).filter((src) => src !== "demo" || env.demoDealsAllowed);
  if (!sources.length) throw new Error("Sample (demo) circulars are disabled on the live site; pick a live source.");
  const radius = Math.max(1, Math.min(25, opts.radiusMiles ?? 5));
  const runId = newId();
  const startedAt = Date.now();
  await db.insert(schema.ingestionRuns).values({ id: runId, source: sources.join("+"), zip: opts.zip, trigger: opts.trigger, status: "running", startedAt });

  const result: IngestionResult = { runId, zip: opts.zip, status: "success", circularsSeen: 0, itemsSeen: 0, dealsUpserted: 0, matched: 0, error: null, log, center: null };
  const errors: string[] = [];
  try {
    const center = await geocodeZip(opts.zip);
    result.center = center;
    logger(`ZIP ${opts.zip} → ${center.city ?? "?"}, ${center.state ?? "?"} (${center.lat.toFixed(3)}, ${center.lng.toFixed(3)})${center.approximate ? " [approximate]" : ""}`);

    if (sources.some((s) => s !== "demo") && !center.approximate) {
      try { await discoverOsmStores(center, radius, logger); } catch (e) { logger(`store discovery failed: ${(e as Error).message}`); }
    }

    let liveCirculars = 0;
    let shelf = new Map<string, ShelfPrice[]>();
    for (const source of sources) {
      if (source === "demo" && liveCirculars > 0 && env.dealSourceMode === "both") {
        logger("Live circulars found; skipping demo fallback");
        continue;
      }
      let circulars: RawCircular[] = [];
      try {
        if (source === "flipp") {
          circulars = await fetchFlippCirculars(opts.zip, { log: logger });
          try {
            await enrichFlippSizes(circulars, await knownSizeText(opts.zip, circulars), { log: logger });
          } catch (e) {
            logger(`Flipp size lookup failed: ${(e as Error).message}`);
          }
        }
        else if (source === "kroger") {
          const pull = await fetchKroger(opts.zip, radius, logger);
          circulars = pull.circulars;
          shelf = indexShelf(pull.shelf);
          if (pull.shelf.length) logger(`Kroger: ${pull.shelf.length} shelf prices to measure Kroger-family ads against`);
        }
        else if (source === "walmart") {
          const pull = await fetchWalmart(center, radius, logger);
          await saveWalmartStores(pull.stores);
          circulars = pull.circulars;
        }
        else circulars = buildDemoCirculars(opts.zip);
      } catch (e) {
        const msg = `${source}: ${(e as Error).message}`;
        errors.push(msg);
        logger(msg);
        continue;
      }
      if (source !== "demo") liveCirculars += circulars.length;
      for (const c of circulars) {
        const stats = await upsertCircular(c, center, logger, { shelf });
        result.circularsSeen++;
        result.itemsSeen += stats.items;
        result.dealsUpserted += stats.upserted;
        result.matched += stats.matched;
      }
    }
    // Second pass: pin down exact locations for circular chains that only have a ZIP-centroid placeholder.
    if (!center.approximate && sources.some((s) => s !== "demo")) {
      const near = await storesNear(center, radius);
      const placeholders = near.filter((s) => s.locationPrecision === "zip_centroid" && s.source !== "demo");
      let looked = 0;
      for (const ph of placeholders) {
        if (looked >= 8) break;
        if (near.some((s) => s.chainSlug === ph.chainSlug && s.locationPrecision === "exact")) continue;
        const chain = resolveChain(ph.chainName);
        looked++;
        const found = await discoverChainStores(center, chain, radius, logger);
        if (found.length) await db.update(schema.stores).set({ active: false, updatedAt: Date.now() }).where(eq(schema.stores.id, ph.id));
      }
    }
    if (liveCirculars > 0 || !env.demoDealsAllowed) {
      await db.update(schema.deals).set({ status: "dead" }).where(and(eq(schema.deals.zip, opts.zip), eq(schema.deals.source, "demo"), eq(schema.deals.status, "active")));
      await db.update(schema.stores).set({ active: false, updatedAt: Date.now() }).where(and(eq(schema.stores.source, "demo"), eq(schema.stores.zip, opts.zip)));
    }
    await expireStaleDeals(opts.zip);
    if (result.circularsSeen === 0) {
      result.status = "failed";
      result.error = errors.join("; ") || "No circulars found for this ZIP";
    } else if (errors.length) {
      result.status = "partial";
      result.error = errors.join("; ");
    }
  } catch (e) {
    result.status = "failed";
    result.error = (e as Error).message;
    logger(`FAILED: ${result.error}`);
  }
  await db.update(schema.ingestionRuns).set({
    status: result.status, finishedAt: Date.now(), circularsSeen: result.circularsSeen, itemsSeen: result.itemsSeen,
    dealsUpserted: result.dealsUpserted, matched: result.matched, error: result.error, log: log.slice(-200),
  }).where(eq(schema.ingestionRuns.id, runId));
  logger(`done in ${((Date.now() - startedAt) / 1000).toFixed(1)}s: ${result.circularsSeen} circulars, ${result.dealsUpserted} deals, ${result.matched} matched`);
  return result;
}

type DealInsert = typeof schema.deals.$inferInsert;

/** Normalize and upsert one circular with its items. Also guarantees a store row for the chain. */
export async function upsertCircular(c: RawCircular, center: GeoPoint, logger: Logger = () => {}, opts: { shelf?: Map<string, ShelfPrice[]> } = {}): Promise<{ items: number; upserted: number; matched: number }> {
  const db = await getDb();
  const chain = resolveChain(c.chainLabel);
  await ensureChainStoreNear(center, chain, c.source, { flippMerchantId: c.flippMerchantId ?? undefined, krogerLocationId: c.krogerLocationId ?? undefined, logoUrl: c.logoUrl ?? undefined });

  const [existing] = await db.select({ id: schema.circulars.id }).from(schema.circulars)
    .where(and(eq(schema.circulars.source, c.source), eq(schema.circulars.externalId, c.externalId), eq(schema.circulars.zip, center.zip))).limit(1);
  const circularId = existing?.id ?? newId();
  const circularRow = { source: c.source, externalId: c.externalId, chainSlug: chain.slug, chainName: chain.name, title: c.title, zip: center.zip, validFrom: c.validFrom, validTo: c.validTo, itemCount: c.items.length, fetchedAt: Date.now() };
  if (existing) await db.update(schema.circulars).set(circularRow).where(eq(schema.circulars.id, circularId));
  else await db.insert(schema.circulars).values({ id: circularId, ...circularRow });

  const normalized: { item: (typeof c.items)[number]; n: NormalizedDeal }[] = [];
  for (const item of c.items) {
    const n = normalizeDeal({ name: item.name, currentPrice: item.currentPrice, originalPrice: item.originalPrice, prePriceText: item.prePriceText, postPriceText: item.postPriceText, saleStory: item.saleStory, disclaimer: item.disclaimer, flippCategory: item.flippCategory, sizeText: item.sizeText });
    if (n.skip) continue;
    // A store's posted price only counts with a unit price we can stand behind: never one built on an assumed size.
    if (c.source === "walmart" && (n.pricePerUnitMicros == null || n.notes.includes("size assumed"))) continue;
    normalized.push({ item, n });
  }
  // Where the ad printed no regular price, measure against the regular price learned from this store's own earlier
  // prices (never for sample ads, whose prices are made up).
  const weekKey = weekKeyOf(c.validFrom);
  // Walmart prices are never kept as price history (Walmart's affiliate terms forbid price tracking), so none is read either.
  const history = c.source === "demo" || c.source === "walmart" ? new Map() : await loadHistory(chain.slug, center.zip, normalized.map((x) => x.n.canonicalId).filter((id): id is string => Boolean(id)), weekKey);
  let learned = 0;
  let shelfPriced = 0;
  // Optional (BENCHMARK_TYPICAL_PRICES): where neither the ad nor the store's history gives a regular price, measure
  // against the BLS regional average instead of our catalog's typical price. Empty when switched off.
  const typical = c.source === "demo" ? new Map<string, Benchmark>() : await typicalIfEnabled(center.state, normalized.map((x) => x.n.canonicalId).filter((id): id is string => Boolean(id)));
  let benchmarked = 0;

  const rows: DealInsert[] = [];
  let matched = 0;
  for (const { item, n: raw } of normalized) {
    let n = raw;
    if (opts.shelf?.size && c.source !== "demo") {
      const withShelf = applyShelfRegular(n, chain.slug, opts.shelf);
      if (withShelf !== n) shelfPriced++;
      n = withShelf;
    }
    const past = n.canonicalId ? history.get(n.canonicalId) : undefined;
    if (past?.length && n.pricePerUnitMicros != null) {
      const reg = learnRegularPrice({ weekKey: weekKeyOf(item.validFrom ?? c.validFrom), pricePerUnitMicros: n.pricePerUnitMicros, packageQty: n.packageQty, packageUnit: n.packageUnit }, past);
      n = applyLearnedRegular(n, reg?.micros ?? null);
      if (n.historyRegularCents != null) learned++;
    }
    if (typical.size && n.canonicalId) {
      const withTypical = applyBenchmarkTypical(n, typical.get(n.canonicalId));
      if (withTypical !== n) benchmarked++;
      n = withTypical;
    }
    if (n.canonicalId) matched++;
    rows.push({
      id: newId(),
      circularId,
      source: c.source,
      externalId: item.externalId,
      chainSlug: chain.slug,
      chainName: chain.name,
      zip: center.zip,
      rawName: item.name,
      rawPriceText: [item.prePriceText, item.currentPrice != null ? `$${item.currentPrice}` : null, item.postPriceText].filter(Boolean).join(" ") || null,
      prePriceText: item.prePriceText ?? null,
      postPriceText: item.postPriceText ?? null,
      saleStory: item.saleStory ?? null,
      imageUrl: item.imageUrl ?? null,
      flippCategory: item.flippCategory ?? null,
      sizeText: item.sizeText ?? null,
      canonicalId: n.canonicalId,
      matchConfidence: n.matchConfidence,
      category: n.category,
      dealType: n.dealType,
      priceCents: n.priceCents,
      originalPriceCents: n.originalPriceCents,
      historyRegularCents: n.historyRegularCents,
      qtyRequired: n.qtyRequired,
      packageQty: n.packageQty,
      packageUnit: n.packageUnit,
      pricePerUnitMicros: n.pricePerUnitMicros,
      discountPct: n.discountPct,
      dealScore: n.dealScore,
      conditions: n.conditions,
      validFrom: item.validFrom ?? c.validFrom,
      validTo: item.validTo ?? c.validTo,
      isFood: n.isFood,
      everyday: item.everyday ?? false,
      // An everyday price is not a deal, whatever it is below the typical price: it ranks with no deal score.
      ...(item.everyday ? { dealScore: 0 } : {}),
    });
  }
  // Multi-row upsert keyed on (source, external_id, zip). Community votes/status are preserved.
  const ex = (col: string) => sql.raw(`excluded.${col}`);
  for (let i = 0; i < rows.length; i += 40) {
    const chunk = rows.slice(i, i + 40);
    await db.insert(schema.deals).values(chunk).onConflictDoUpdate({
      target: [schema.deals.source, schema.deals.externalId, schema.deals.zip],
      set: {
        circularId: ex("circular_id"), chainSlug: ex("chain_slug"), chainName: ex("chain_name"), rawName: ex("raw_name"), rawPriceText: ex("raw_price_text"),
        prePriceText: ex("pre_price_text"), postPriceText: ex("post_price_text"), saleStory: ex("sale_story"), imageUrl: ex("image_url"), flippCategory: ex("flipp_category"),
        // Fine print looked up earlier is kept when this pull did not look it up again.
        sizeText: sql.raw("coalesce(excluded.size_text, deals.size_text)"),
        canonicalId: ex("canonical_id"), matchConfidence: ex("match_confidence"), category: ex("category"), dealType: ex("deal_type"), priceCents: ex("price_cents"),
        originalPriceCents: ex("original_price_cents"), historyRegularCents: ex("history_regular_cents"), qtyRequired: ex("qty_required"), packageQty: ex("package_qty"), packageUnit: ex("package_unit"),
        pricePerUnitMicros: ex("price_per_unit_micros"), discountPct: ex("discount_pct"), dealScore: ex("deal_score"), conditions: ex("conditions"),
        validFrom: ex("valid_from"), validTo: ex("valid_to"), isFood: ex("is_food"), everyday: ex("everyday"),
      },
    });
  }
  // Keep every real price permanently: deals are purged two weeks after their ad ends, the history is not.
  // Never Walmart's: its affiliate terms forbid price tracking on its products.
  const observed = await recordObservations(rows.filter((r) => r.source !== "walmart").map((r) => ({
    source: r.source, externalId: r.externalId, zip: r.zip, chainSlug: r.chainSlug, chainName: r.chainName, rawName: r.rawName, rawPriceText: r.rawPriceText ?? null,
    canonicalId: r.canonicalId ?? null, matchConfidence: r.matchConfidence ?? 0, dealType: r.dealType ?? "regular", priceCents: r.priceCents ?? null,
    originalPriceCents: r.originalPriceCents ?? null, qtyRequired: r.qtyRequired ?? 1, packageQty: r.packageQty ?? null, packageUnit: r.packageUnit ?? null,
    pricePerUnitMicros: r.pricePerUnitMicros ?? null, conditions: r.conditions, validFrom: r.validFrom, validTo: r.validTo, isFood: r.isFood ?? true,
  })));
  logger(`${chain.name}: ${rows.length} deals (${matched} matched to catalog,${shelfPriced ? ` ${shelfPriced} priced against the store's shelf price,` : ""} ${learned} priced against this store's history,${benchmarked ? ` ${benchmarked} against the BLS regional average,` : ""} ${observed} prices recorded)`);
  return { items: c.items.length, upserted: rows.length, matched };
}

/** Fine print already looked up for these Flipp items in this ZIP, so a refresh does not fetch it again. */
async function knownSizeText(zip: string, circulars: RawCircular[]): Promise<Map<string, string>> {
  const ids = [...new Set(circulars.flatMap((c) => c.items.map((i) => i.externalId)))];
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const db = await getDb();
  for (let i = 0; i < ids.length; i += 300) {
    const rows = await db.select({ externalId: schema.deals.externalId, sizeText: schema.deals.sizeText }).from(schema.deals)
      .where(and(eq(schema.deals.source, "flipp"), eq(schema.deals.zip, zip), inArray(schema.deals.externalId, ids.slice(i, i + 300))));
    for (const r of rows) if (r.sizeText != null) out.set(r.externalId, r.sizeText);
  }
  return out;
}

/** Deals whose circular expired are no longer offered; they stay for history until housekeeping. */
export async function expireStaleDeals(zip: string) {
  const db = await getDb();
  await db.update(schema.deals).set({ status: "dead" }).where(and(eq(schema.deals.zip, zip), lt(schema.deals.validTo, Date.now() - 86400000), eq(schema.deals.status, "active")));
}

/** Lazy freshness guard used by every read path: pull a ZIP if we have nothing recent for it. */
/** A run still marked "running" after this long died with its function (timeout, redeploy) and no longer blocks a retry. */
const RUN_STALE_MS = 10 * 60 * 1000;

export type FreshResult = { fresh: boolean; ran: boolean; refreshing?: boolean; result?: IngestionResult };

/** True when we already hold ads for this ZIP that are still running (so showing it costs no scrape). */
export async function zipHasCurrentAds(zip: string): Promise<boolean> {
  const db = await getDb();
  const [row] = await db.select({ id: schema.circulars.id }).from(schema.circulars)
    .where(and(eq(schema.circulars.zip, zip), gte(schema.circulars.validTo, Date.now()), ...(env.demoDealsAllowed ? [] : [ne(schema.circulars.source, "demo")]))).limit(1);
  return Boolean(row);
}

/**
 * Makes sure a ZIP has this week's ads without making the shopper wait for a scrape.
 *
 * - Ads pulled in the last ~20h: nothing to do.
 * - Older ads that are still running this week: the page is served from them right away and the
 *   re-pull happens after the response is sent (a full pull takes 10s to minutes once Kroger shelf
 *   prices and size lookups are in). Pass `wait: true` to block instead.
 * - No current ads at all (a ZIP's first use, or a forced refresh): pull now, since there is nothing to show.
 *
 * A pull already running for the ZIP on any instance is never started twice.
 */
export async function ensureFreshDeals(zip: string, radiusMiles = 5, opts: { force?: boolean; wait?: boolean; trigger?: IngestTrigger } = {}): Promise<FreshResult> {
  const db = await getDb();
  const now = Date.now();
  const [recent] = await db.select({ fetchedAt: schema.circulars.fetchedAt }).from(schema.circulars)
    .where(and(eq(schema.circulars.zip, zip), gte(schema.circulars.validTo, now), ...(env.demoDealsAllowed ? [] : [ne(schema.circulars.source, "demo")]))).orderBy(desc(schema.circulars.fetchedAt)).limit(1);
  if (!opts.force && recent && now - recent.fetchedAt < FRESH_MS) return { fresh: true, ran: false };
  const [lastRun] = await db.select({ status: schema.ingestionRuns.status, startedAt: schema.ingestionRuns.startedAt }).from(schema.ingestionRuns)
    .where(eq(schema.ingestionRuns.zip, zip)).orderBy(desc(schema.ingestionRuns.startedAt)).limit(1);
  const inFlight = locks.has(zip) || (lastRun?.status === "running" && now - lastRun.startedAt < RUN_STALE_MS);
  // Back off after a failure so a broken upstream can't make every page load slow.
  const backingOff = lastRun?.status === "failed" && now - lastRun.startedAt < 15 * 60 * 1000;
  if (!opts.force && recent && (inFlight || backingOff)) return { fresh: false, ran: false, refreshing: inFlight };
  const run = () => runIngestion({ zip, trigger: opts.trigger ?? "lazy", radiusMiles });
  if (!opts.force && recent && !opts.wait) {
    runAfterResponse(run);
    return { fresh: false, ran: false, refreshing: true };
  }
  const result = await run();
  return { fresh: result.status !== "failed", ran: true, result };
}

/** Runs work after the response is sent (Vercel keeps the function alive for it); outside a request it just runs detached. */
function runAfterResponse(task: () => Promise<unknown>) {
  try {
    after(task);
  } catch {
    void task().catch(() => {});
  }
}

/** All ZIPs with at least one onboarded household, for the weekly cron. */
export async function activeZips(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select({ zip: schema.profiles.zip }).from(schema.profiles).where(and(eq(schema.profiles.onboarded, true)));
  return [...new Set(rows.map((r) => r.zip).filter((z): z is string => Boolean(z)))];
}

/** Nightly maintenance: purge old deals/circulars/runs, apply community verdicts. */
export async function housekeeping(): Promise<{ deletedDeals: number; deletedCirculars: number; deletedRuns: number; killed: number }> {
  const db = await getDb();
  const cutoff = Date.now() - 14 * 86400000;
  const oldCirculars = await db.select({ id: schema.circulars.id }).from(schema.circulars).where(lt(schema.circulars.validTo, cutoff));
  let deletedDeals = 0;
  if (oldCirculars.length) {
    const ids = oldCirculars.map((c) => c.id);
    for (let i = 0; i < ids.length; i += 100) {
      const r = await db.delete(schema.deals).where(inArray(schema.deals.circularId, ids.slice(i, i + 100))).returning({ id: schema.deals.id });
      deletedDeals += r.length;
    }
    await db.delete(schema.circulars).where(lt(schema.circulars.validTo, cutoff));
  }
  const runs = await db.delete(schema.ingestionRuns).where(lt(schema.ingestionRuns.startedAt, Date.now() - 30 * 86400000)).returning({ id: schema.ingestionRuns.id });
  const killed = await db.update(schema.deals).set({ status: "dead" })
    .where(and(eq(schema.deals.status, "suspect"), sql`${schema.deals.deadVotes} + ${schema.deals.soldOutVotes} >= 3 AND ${schema.deals.deadVotes} + ${schema.deals.soldOutVotes} > ${schema.deals.verifiedVotes} * 2`))
    .returning({ id: schema.deals.id, source: schema.deals.source, externalId: schema.deals.externalId, zip: schema.deals.zip, validFrom: schema.deals.validFrom });
  // Prices shoppers reported wrong must not teach us a store's regular price.
  await rejectObservations(killed);
  return { deletedDeals, deletedCirculars: oldCirculars.length, deletedRuns: runs.length, killed: killed.length };
}
