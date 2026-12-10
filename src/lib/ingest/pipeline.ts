import { and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { applyLearnedRegular, normalizeDeal, type NormalizedDeal } from "@/lib/normalize";
import { learnRegularPrice } from "@/lib/prices/history";
import { loadHistory, recordObservations, rejectObservations, weekKeyOf } from "@/lib/prices/store";
import { geocodeZip, type GeoPoint } from "./geocode";
import { discoverOsmStores, discoverChainStores, ensureChainStoreNear, storesNear } from "./stores";
import { resolveChain } from "./chains";
import { fetchFlippCirculars } from "./flipp";
import { buildDemoCirculars } from "./demo";
import { fetchKrogerCirculars } from "./kroger";
import type { Logger, RawCircular } from "./types";

export type IngestSource = "flipp" | "demo" | "kroger";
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
  if (env.kroger.enabled && mode !== "demo") s.splice(1, 0, "kroger");
  return s;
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
  const sources = opts.sources?.length ? opts.sources : defaultSources();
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
    for (const source of sources) {
      if (source === "demo" && liveCirculars > 0 && env.dealSourceMode === "both") {
        logger("Live circulars found; skipping demo fallback");
        continue;
      }
      let circulars: RawCircular[] = [];
      try {
        if (source === "flipp") circulars = await fetchFlippCirculars(opts.zip, { log: logger });
        else if (source === "kroger") circulars = await fetchKrogerCirculars(opts.zip, radius, logger);
        else circulars = buildDemoCirculars(opts.zip);
      } catch (e) {
        const msg = `${source}: ${(e as Error).message}`;
        errors.push(msg);
        logger(msg);
        continue;
      }
      if (source !== "demo") liveCirculars += circulars.length;
      for (const c of circulars) {
        const stats = await upsertCircular(c, center, logger);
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
    if (liveCirculars > 0) {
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
export async function upsertCircular(c: RawCircular, center: GeoPoint, logger: Logger = () => {}): Promise<{ items: number; upserted: number; matched: number }> {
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
    const n = normalizeDeal({ name: item.name, currentPrice: item.currentPrice, originalPrice: item.originalPrice, prePriceText: item.prePriceText, postPriceText: item.postPriceText, saleStory: item.saleStory, disclaimer: item.disclaimer, flippCategory: item.flippCategory });
    if (!n.skip) normalized.push({ item, n });
  }
  // Where the ad printed no regular price, measure against the regular price learned from this store's own earlier
  // prices (never for sample ads, whose prices are made up).
  const weekKey = weekKeyOf(c.validFrom);
  const history = c.source === "demo" ? new Map() : await loadHistory(chain.slug, center.zip, normalized.map((x) => x.n.canonicalId).filter((id): id is string => Boolean(id)), weekKey);
  let learned = 0;

  const rows: DealInsert[] = [];
  let matched = 0;
  for (const { item, n: raw } of normalized) {
    let n = raw;
    const past = n.canonicalId ? history.get(n.canonicalId) : undefined;
    if (past?.length && n.pricePerUnitMicros != null) {
      const reg = learnRegularPrice({ weekKey: weekKeyOf(item.validFrom ?? c.validFrom), pricePerUnitMicros: n.pricePerUnitMicros, packageQty: n.packageQty, packageUnit: n.packageUnit }, past);
      n = applyLearnedRegular(n, reg?.micros ?? null);
      if (n.historyRegularCents != null) learned++;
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
        canonicalId: ex("canonical_id"), matchConfidence: ex("match_confidence"), category: ex("category"), dealType: ex("deal_type"), priceCents: ex("price_cents"),
        originalPriceCents: ex("original_price_cents"), historyRegularCents: ex("history_regular_cents"), qtyRequired: ex("qty_required"), packageQty: ex("package_qty"), packageUnit: ex("package_unit"),
        pricePerUnitMicros: ex("price_per_unit_micros"), discountPct: ex("discount_pct"), dealScore: ex("deal_score"), conditions: ex("conditions"),
        validFrom: ex("valid_from"), validTo: ex("valid_to"), isFood: ex("is_food"),
      },
    });
  }
  // Keep every real price permanently: deals are purged two weeks after their ad ends, the history is not.
  const observed = await recordObservations(rows.map((r) => ({
    source: r.source, externalId: r.externalId, zip: r.zip, chainSlug: r.chainSlug, chainName: r.chainName, rawName: r.rawName, rawPriceText: r.rawPriceText ?? null,
    canonicalId: r.canonicalId ?? null, matchConfidence: r.matchConfidence ?? 0, dealType: r.dealType ?? "regular", priceCents: r.priceCents ?? null,
    originalPriceCents: r.originalPriceCents ?? null, qtyRequired: r.qtyRequired ?? 1, packageQty: r.packageQty ?? null, packageUnit: r.packageUnit ?? null,
    pricePerUnitMicros: r.pricePerUnitMicros ?? null, conditions: r.conditions, validFrom: r.validFrom, validTo: r.validTo, isFood: r.isFood ?? true,
  })));
  logger(`${chain.name}: ${rows.length} deals (${matched} matched to catalog, ${learned} priced against this store's history, ${observed} prices recorded)`);
  return { items: c.items.length, upserted: rows.length, matched };
}

/** Deals whose circular expired are no longer offered; they stay for history until housekeeping. */
export async function expireStaleDeals(zip: string) {
  const db = await getDb();
  await db.update(schema.deals).set({ status: "dead" }).where(and(eq(schema.deals.zip, zip), lt(schema.deals.validTo, Date.now() - 86400000), eq(schema.deals.status, "active")));
}

/** Lazy freshness guard used by every read path: pull a ZIP if we have nothing recent for it. */
export async function ensureFreshDeals(zip: string, radiusMiles = 5, opts: { force?: boolean; trigger?: IngestTrigger } = {}): Promise<{ fresh: boolean; ran: boolean; result?: IngestionResult }> {
  const db = await getDb();
  const [recent] = await db.select({ fetchedAt: schema.circulars.fetchedAt }).from(schema.circulars)
    .where(and(eq(schema.circulars.zip, zip), gte(schema.circulars.validTo, Date.now()))).orderBy(desc(schema.circulars.fetchedAt)).limit(1);
  if (!opts.force && recent && Date.now() - recent.fetchedAt < FRESH_MS) return { fresh: true, ran: false };
  const [lastRun] = await db.select().from(schema.ingestionRuns).where(eq(schema.ingestionRuns.zip, zip)).orderBy(desc(schema.ingestionRuns.startedAt)).limit(1);
  // Back off after a failure so a broken upstream can't make every page load slow.
  if (!opts.force && lastRun && lastRun.status === "failed" && Date.now() - lastRun.startedAt < 15 * 60 * 1000 && recent) return { fresh: false, ran: false };
  const result = await runIngestion({ zip, trigger: opts.trigger ?? "lazy", radiusMiles });
  return { fresh: result.status !== "failed", ran: true, result };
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
