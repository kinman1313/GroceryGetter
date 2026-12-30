import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import { env } from "@/lib/env";
import { getDb, schema } from "@/db";
import type { Deal, Store } from "@/db/schema";
import { CATEGORY_ORDER } from "@/data/catalog";
import { newId } from "@/lib/ids";
import { geocodeZip } from "@/lib/ingest/geocode";
import { storesNear } from "@/lib/ingest/stores";
import { ensureFreshDeals } from "@/lib/ingest/pipeline";
import { dealNameFitsProduct } from "@/lib/normalize/match";
import { setProfileLocation } from "./profile";
import { track } from "./events";

/** On the live site, sample (demo) ads are filtered out of every deal query. */
const liveOnly = () => (env.demoDealsAllowed ? [] : [ne(schema.deals.source, "demo")]);
/**
 * Only sales are browsed as deals: a store's everyday price (Walmart's) prices plans but is not a deal. Walmart prices
 * also get no grace day past validTo, since its affiliate terms allow prices at most 24 hours old.
 */
const dealsOnly = () => [eq(schema.deals.everyday, false), sql`(${schema.deals.source} != 'walmart' or ${schema.deals.validTo} >= ${Date.now()})`];

export type DealFilters = { category?: string | null; chainSlug?: string | null; q?: string | null; minDiscount?: number | null; sort?: "score" | "discount" | "unit_price" | "price" | "newest"; onlyMatched?: boolean; limit?: number; offset?: number };

export type NearbyContext = { zip: string; center: { lat: number; lng: number; city: string | null; state: string | null }; stores: (Store & { distanceMiles: number })[]; chainSlugs: string[]; live: boolean };

/** Everything a page needs to show "deals near me": geocoded center, stores within radius, freshness. */
export async function nearbyContext(opts: { userId?: string; zip: string; radiusMiles: number; excludedStoreIds?: string[]; refresh?: boolean; known?: { lat: number | null; lng: number | null; city: string | null } }): Promise<NearbyContext> {
  const fresh = await ensureFreshDeals(opts.zip, opts.radiusMiles, { force: opts.refresh });
  const center = await geocodeZip(opts.zip);
  // Only write the profile's location when it changed, not on every page view.
  const k = opts.known;
  const locationKnown = k != null && k.lat === center.lat && k.lng === center.lng && k.city === center.city;
  if (opts.userId && !center.approximate && !locationKnown) await setProfileLocation(opts.userId, { lat: center.lat, lng: center.lng, city: center.city, state: center.state });
  let stores = (await storesNear(center, opts.radiusMiles)).filter((s) => !(opts.excludedStoreIds ?? []).includes(s.id));
  const db = await getDb();
  const liveChains = await db.selectDistinct({ chainSlug: schema.deals.chainSlug, source: schema.deals.source }).from(schema.deals)
    .where(and(eq(schema.deals.zip, opts.zip), gte(schema.deals.validTo, Date.now() - 86400000), eq(schema.deals.status, "active"), ...liveOnly()));
  const live = liveChains.some((c) => c.source !== "demo");
  if (live) stores = stores.filter((s) => s.source !== "demo");
  const withDeals = new Set(liveChains.filter((c) => !live || c.source !== "demo").map((c) => c.chainSlug));
  // Stores with a circular first, then other grocers nearby (still useful for routing/handoff).
  stores.sort((a, b) => Number(withDeals.has(b.chainSlug)) - Number(withDeals.has(a.chainSlug)) || a.distanceMiles - b.distanceMiles);
  return { zip: opts.zip, center, stores, chainSlugs: [...new Set(stores.map((s) => s.chainSlug))].filter((c) => withDeals.has(c)), live: live || !fresh.fresh ? live : false };
}

export async function queryDeals(ctx: NearbyContext, f: DealFilters = {}): Promise<{ deals: Deal[]; total: number }> {
  const db = await getDb();
  if (!ctx.chainSlugs.length) return { deals: [], total: 0 };
  const where = [eq(schema.deals.zip, ctx.zip), gte(schema.deals.validTo, Date.now() - 86400000), inArray(schema.deals.chainSlug, ctx.chainSlugs), eq(schema.deals.isFood, true), sql`${schema.deals.status} != 'dead'`, ...liveOnly(), ...dealsOnly()];
  if (f.category) where.push(eq(schema.deals.category, f.category));
  if (f.chainSlug) where.push(eq(schema.deals.chainSlug, f.chainSlug));
  if (f.onlyMatched !== false) where.push(sql`${schema.deals.canonicalId} is not null and ${schema.deals.matchConfidence} >= 0.5`);
  if (f.minDiscount != null) where.push(gte(schema.deals.discountPct, f.minDiscount));
  if (f.q) {
    const like = `%${f.q.trim().toLowerCase().replace(/[%_]/g, "")}%`;
    where.push(sql`(lower(${schema.deals.rawName}) like ${like} or lower(coalesce(${schema.deals.canonicalId}, '')) like ${like} or lower(${schema.deals.chainName}) like ${like})`);
  }
  const order = f.sort === "discount" ? [desc(schema.deals.discountPct)] : f.sort === "unit_price" ? [sql`${schema.deals.pricePerUnitMicros} is null`, schema.deals.pricePerUnitMicros] : f.sort === "price" ? [sql`${schema.deals.priceCents} is null`, schema.deals.priceCents] : f.sort === "newest" ? [desc(schema.deals.createdAt)] : [desc(schema.deals.dealScore), desc(schema.deals.discountPct)];
  const [{ total }] = await db.select({ total: sql<number>`count(*)` }).from(schema.deals).where(and(...where));
  const rows = await db.select().from(schema.deals).where(and(...where)).orderBy(...order).limit(f.limit ?? 60).offset(f.offset ?? 0);
  // Rows matched before the species guard existed can name pork under a beef product; hide them until the next ingest re-matches them.
  const deals = rows.filter((d) => !d.canonicalId || dealNameFitsProduct(d.rawName, d.canonicalId));
  return { deals, total: Math.max(0, Number(total) - (rows.length - deals.length)) };
}

/** Best deal per canonical product across nearby stores (dashboard "top deals" + store comparison). */
export async function topDealsByProduct(ctx: NearbyContext, limit = 24) {
  const { deals } = await queryDeals(ctx, { sort: "score", limit: 400, minDiscount: 0.2 });
  const seen = new Set<string>();
  const out: Deal[] = [];
  for (const d of deals) {
    if (!d.canonicalId || seen.has(d.canonicalId)) continue;
    seen.add(d.canonicalId);
    out.push(d);
    if (out.length >= limit) break;
  }
  return out;
}

export async function dealStats(ctx: NearbyContext) {
  const db = await getDb();
  if (!ctx.chainSlugs.length) return { total: 0, heavy: 0, chains: 0, categories: [] as { category: string; n: number }[], lastFetchedAt: null as number | null };
  const where = and(eq(schema.deals.zip, ctx.zip), gte(schema.deals.validTo, Date.now() - 86400000), inArray(schema.deals.chainSlug, ctx.chainSlugs), eq(schema.deals.isFood, true), sql`${schema.deals.status} != 'dead'`, sql`${schema.deals.canonicalId} is not null and ${schema.deals.matchConfidence} >= 0.5`, ...liveOnly(), ...dealsOnly());
  const [agg] = await db.select({ total: sql<number>`count(*)`, heavy: sql<number>`sum(case when ${schema.deals.discountPct} >= 0.2 then 1 else 0 end)`, chains: sql<number>`count(distinct ${schema.deals.chainSlug})` }).from(schema.deals).where(where);
  const cats = await db.select({ category: schema.deals.category, n: sql<number>`count(*)` }).from(schema.deals).where(where).groupBy(schema.deals.category);
  const [last] = await db.select({ fetchedAt: schema.circulars.fetchedAt }).from(schema.circulars).where(and(eq(schema.circulars.zip, ctx.zip), ...(env.demoDealsAllowed ? [] : [ne(schema.circulars.source, "demo")]))).orderBy(desc(schema.circulars.fetchedAt)).limit(1);
  const categories = cats.map((c) => ({ category: c.category, n: Number(c.n) })).sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
  return { total: Number(agg?.total ?? 0), heavy: Number(agg?.heavy ?? 0), chains: Number(agg?.chains ?? 0), categories, lastFetchedAt: last?.fetchedAt ?? null };
}

/** Community verification: one vote per user per deal; enough "dead"/"sold out" votes flips status. */
export async function voteDeal(userId: string, dealId: string, vote: "dead" | "sold_out" | "verified") {
  const db = await getDb();
  const [deal] = await db.select().from(schema.deals).where(and(eq(schema.deals.id, dealId), ...liveOnly()));
  if (!deal) throw new Error("Deal not found");
  const [existing] = await db.select().from(schema.dealVotes).where(and(eq(schema.dealVotes.dealId, dealId), eq(schema.dealVotes.userId, userId)));
  await db.transaction(async (tx) => {
    if (existing) {
      if (existing.vote === vote) { await tx.delete(schema.dealVotes).where(eq(schema.dealVotes.id, existing.id)); return; }
      await tx.update(schema.dealVotes).set({ vote }).where(eq(schema.dealVotes.id, existing.id));
    } else await tx.insert(schema.dealVotes).values({ id: newId(), dealId, userId, vote });
  });
  const counts = await db.select({ vote: schema.dealVotes.vote, n: sql<number>`count(*)` }).from(schema.dealVotes).where(eq(schema.dealVotes.dealId, dealId)).groupBy(schema.dealVotes.vote);
  const n = (v: string) => Number(counts.find((c) => c.vote === v)?.n ?? 0);
  const dead = n("dead"), soldOut = n("sold_out"), verified = n("verified");
  const negative = dead + soldOut;
  const status: Deal["status"] = negative >= 3 && negative > verified * 2 ? "dead" : negative >= 1 && negative > verified ? "suspect" : "active";
  await db.update(schema.deals).set({ deadVotes: dead, soldOutVotes: soldOut, verifiedVotes: verified, status }).where(eq(schema.deals.id, dealId));
  await track(userId, "deal.voted", { dealId, vote, status });
  const myVote = existing && existing.vote === vote ? null : vote;
  return { deadVotes: dead, soldOutVotes: soldOut, verifiedVotes: verified, status, myVote };
}

export async function userVotes(userId: string, dealIds: string[]): Promise<Record<string, string>> {
  if (!dealIds.length) return {};
  const db = await getDb();
  const rows = await db.select().from(schema.dealVotes).where(and(eq(schema.dealVotes.userId, userId), inArray(schema.dealVotes.dealId, dealIds)));
  return Object.fromEntries(rows.map((r) => [r.dealId, r.vote]));
}
