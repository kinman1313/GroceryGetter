import { and, desc, eq, gte, inArray, like, lt, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { newId } from "@/lib/ids";
import { storeRegularCents } from "@/lib/normalize";
import { dealNameFitsProduct } from "@/lib/normalize/match";
import { currentCircularWeek } from "@/lib/ingest/types";
import { HISTORY_WEEKS, priceRegion, type PriceObservation } from "./history";

/** A deal as stored: the fields an observation is built from. */
export type ObservableDeal = {
  source: string; externalId: string; zip: string; chainSlug: string; chainName: string; rawName: string; rawPriceText: string | null;
  canonicalId: string | null; matchConfidence: number; dealType: string; priceCents: number | null; originalPriceCents: number | null;
  qtyRequired: number; packageQty: number | null; packageUnit: string | null; pricePerUnitMicros: number | null;
  conditions: { loyaltyRequired?: boolean } | null; validFrom: number; validTo: number; isFood: boolean;
};

/** The circular week (YYYY-MM-DD, its Wednesday) a price belongs to. */
export const weekKeyOf = (validFrom: number) => currentCircularWeek(new Date(validFrom)).weekKey;

/** Only real prices go into history: never sample ads, non-food or items with no price. */
export const isRecordable = (d: Pick<ObservableDeal, "source" | "isFood" | "priceCents">) => d.source !== "demo" && d.isFood && d.priceCents != null && d.priceCents > 0;

/** Build the history row for a deal. */
export function observationFor(d: ObservableDeal, now = Date.now()): typeof schema.priceObservations.$inferInsert {
  const printed = storeRegularCents(d.priceCents, d.originalPriceCents);
  const regularPerUnitMicros = printed != null && d.pricePerUnitMicros != null && d.priceCents ? Math.round((d.pricePerUnitMicros * printed) / d.priceCents) : null;
  return {
    id: newId(), source: d.source, externalId: d.externalId, zip: d.zip, region: priceRegion(d.zip), weekKey: weekKeyOf(d.validFrom),
    chainSlug: d.chainSlug, chainName: d.chainName, rawName: d.rawName, rawPriceText: d.rawPriceText, canonicalId: d.canonicalId,
    matchConfidence: d.matchConfidence, dealType: d.dealType, priceCents: d.priceCents, originalPriceCents: printed, qtyRequired: d.qtyRequired,
    packageQty: d.packageQty, packageUnit: d.packageUnit, pricePerUnitMicros: d.pricePerUnitMicros, regularPerUnitMicros,
    loyaltyRequired: Boolean(d.conditions?.loyaltyRequired), rejected: false, validFrom: d.validFrom, validTo: d.validTo, firstSeenAt: now, lastSeenAt: now,
  };
}

/** Add this week's prices to history. Re-seeing the same ad item in the same week updates it in place. */
export async function recordObservations(deals: ObservableDeal[]): Promise<number> {
  return upsertObservationRows(deals.filter(isRecordable).map((d) => observationFor(d)));
}

/** Insert history rows; a row for the same source item, ZIP and week replaces the earlier one. */
export async function upsertObservationRows(rows: (typeof schema.priceObservations.$inferInsert)[]): Promise<number> {
  if (!rows.length) return 0;
  const db = await getDb();
  const ex = (col: string) => sql.raw(`excluded.${col}`);
  for (let i = 0; i < rows.length; i += 40) {
    await db.insert(schema.priceObservations).values(rows.slice(i, i + 40)).onConflictDoUpdate({
      target: [schema.priceObservations.source, schema.priceObservations.externalId, schema.priceObservations.zip, schema.priceObservations.weekKey],
      set: {
        rawName: ex("raw_name"), rawPriceText: ex("raw_price_text"), canonicalId: ex("canonical_id"), matchConfidence: ex("match_confidence"),
        dealType: ex("deal_type"), priceCents: ex("price_cents"), originalPriceCents: ex("original_price_cents"), qtyRequired: ex("qty_required"),
        packageQty: ex("package_qty"), packageUnit: ex("package_unit"), pricePerUnitMicros: ex("price_per_unit_micros"),
        regularPerUnitMicros: ex("regular_per_unit_micros"), loyaltyRequired: ex("loyalty_required"), validFrom: ex("valid_from"), validTo: ex("valid_to"),
        lastSeenAt: ex("last_seen_at"),
      },
    });
  }
  return rows.length;
}

/** Earlier prices at one chain in one region for these products, grouped by product. Rejected prices are left out. */
export async function loadHistory(chainSlug: string, zip: string, canonicalIds: string[], beforeWeekKey: string): Promise<Map<string, PriceObservation[]>> {
  const out = new Map<string, PriceObservation[]>();
  const ids = [...new Set(canonicalIds)];
  if (!ids.length) return out;
  const db = await getDb();
  const since = new Date(Date.parse(`${beforeWeekKey}T00:00:00Z`) - HISTORY_WEEKS * 7 * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < ids.length; i += 200) {
    const rows = await db.select({
      canonicalId: schema.priceObservations.canonicalId, weekKey: schema.priceObservations.weekKey, pricePerUnitMicros: schema.priceObservations.pricePerUnitMicros,
      regularPerUnitMicros: schema.priceObservations.regularPerUnitMicros, packageQty: schema.priceObservations.packageQty, packageUnit: schema.priceObservations.packageUnit,
      source: schema.priceObservations.source, rawName: schema.priceObservations.rawName,
    }).from(schema.priceObservations).where(and(
      eq(schema.priceObservations.chainSlug, chainSlug), eq(schema.priceObservations.region, priceRegion(zip)),
      inArray(schema.priceObservations.canonicalId, ids.slice(i, i + 200)), gte(schema.priceObservations.weekKey, since),
      lt(schema.priceObservations.weekKey, beforeWeekKey), eq(schema.priceObservations.rejected, false),
      gte(schema.priceObservations.matchConfidence, 0.5),
    ));
    for (const r of rows) {
      if (!r.canonicalId || r.pricePerUnitMicros == null) continue;
      // History is permanent and never edited, but a price recorded under the wrong animal (pork steaks filed as beef) must not set a beef product's regular price.
      if (!dealNameFitsProduct(r.rawName, r.canonicalId)) continue;
      const list = out.get(r.canonicalId) ?? [];
      list.push({ weekKey: r.weekKey, pricePerUnitMicros: r.pricePerUnitMicros, regularPerUnitMicros: r.regularPerUnitMicros, packageQty: r.packageQty, packageUnit: r.packageUnit, source: r.source });
      out.set(r.canonicalId, list);
    }
  }
  return out;
}

/** Remove the prices a scanned receipt added (when the household deletes the scan, or rescans it). */
export async function deleteReceiptObservations(receiptId: string): Promise<void> {
  const db = await getDb();
  await db.delete(schema.priceObservations).where(and(eq(schema.priceObservations.source, "receipt"), like(schema.priceObservations.externalId, `${receiptId}:%`)));
}

/** Shoppers voted a deal's price wrong: keep it out of history. */
export async function rejectObservations(deals: { source: string; externalId: string; zip: string; validFrom: number }[]): Promise<void> {
  if (!deals.length) return;
  const db = await getDb();
  for (const d of deals) {
    await db.update(schema.priceObservations).set({ rejected: true }).where(and(
      eq(schema.priceObservations.source, d.source), eq(schema.priceObservations.externalId, d.externalId),
      eq(schema.priceObservations.zip, d.zip), eq(schema.priceObservations.weekKey, weekKeyOf(d.validFrom)),
    ));
  }
}

export type PriceHistoryStats = {
  observations: number; matched: number; withPrintedRegular: number; products: number; chains: number; regions: number;
  weeks: number; firstWeek: string | null; lastWeek: string | null;
  byChain: { chainName: string; observations: number; weeks: number }[];
};

/** Size and reach of the price history, for the admin console. */
export async function priceHistoryStats(): Promise<PriceHistoryStats> {
  const db = await getDb();
  const o = schema.priceObservations;
  const [t] = await db.select({
    observations: sql<number>`count(*)`,
    matched: sql<number>`coalesce(sum(case when ${o.canonicalId} is not null then 1 else 0 end), 0)`,
    withPrintedRegular: sql<number>`coalesce(sum(case when ${o.originalPriceCents} is not null then 1 else 0 end), 0)`,
    products: sql<number>`count(distinct ${o.canonicalId})`,
    chains: sql<number>`count(distinct ${o.chainSlug})`,
    regions: sql<number>`count(distinct ${o.region})`,
    weeks: sql<number>`count(distinct ${o.weekKey})`,
    firstWeek: sql<string | null>`min(${o.weekKey})`,
    lastWeek: sql<string | null>`max(${o.weekKey})`,
  }).from(o);
  const byChain = await db.select({ chainName: sql<string>`max(${o.chainName})`, observations: sql<number>`count(*)`, weeks: sql<number>`count(distinct ${o.weekKey})` })
    .from(o).groupBy(o.chainSlug).orderBy(desc(sql`count(*)`)).limit(12);
  return {
    observations: Number(t.observations), matched: Number(t.matched), withPrintedRegular: Number(t.withPrintedRegular), products: Number(t.products),
    chains: Number(t.chains), regions: Number(t.regions), weeks: Number(t.weeks), firstWeek: t.firstWeek, lastWeek: t.lastWeek,
    byChain: byChain.map((r) => ({ chainName: r.chainName, observations: Number(r.observations), weeks: Number(r.weeks) })),
  };
}

const CSV_COLUMNS = [
  "week_key", "chain_name", "chain_slug", "zip", "region", "source", "raw_name", "raw_price_text", "canonical_id", "match_confidence", "deal_type",
  "price_cents", "original_price_cents", "qty_required", "package_qty", "package_unit", "price_per_unit_micros", "regular_per_unit_micros",
  "loyalty_required", "rejected", "valid_from", "valid_to", "first_seen_at", "last_seen_at",
] as const;

const csvCell = (v: unknown) => {
  if (v == null) return "";
  const s = typeof v === "boolean" ? (v ? "1" : "0") : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The whole price history as CSV, a page at a time, so the export stays small in memory whatever its size. */
export function priceHistoryCsv(pageSize = 5000): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  let offset = 0;
  let headerSent = false;
  return new ReadableStream({
    async pull(controller) {
      if (!headerSent) { headerSent = true; controller.enqueue(enc.encode(CSV_COLUMNS.join(",") + "\n")); return; }
      const db = await getDb();
      const o = schema.priceObservations;
      const rows = await db.select({
        week_key: o.weekKey, chain_name: o.chainName, chain_slug: o.chainSlug, zip: o.zip, region: o.region, source: o.source, raw_name: o.rawName,
        raw_price_text: o.rawPriceText, canonical_id: o.canonicalId, match_confidence: o.matchConfidence, deal_type: o.dealType, price_cents: o.priceCents,
        original_price_cents: o.originalPriceCents, qty_required: o.qtyRequired, package_qty: o.packageQty, package_unit: o.packageUnit,
        price_per_unit_micros: o.pricePerUnitMicros, regular_per_unit_micros: o.regularPerUnitMicros, loyalty_required: o.loyaltyRequired, rejected: o.rejected,
        valid_from: o.validFrom, valid_to: o.validTo, first_seen_at: o.firstSeenAt, last_seen_at: o.lastSeenAt,
      }).from(o).orderBy(o.weekKey, o.id).limit(pageSize).offset(offset);
      offset += rows.length;
      if (rows.length) controller.enqueue(enc.encode(rows.map((r) => CSV_COLUMNS.map((c) => csvCell(r[c])).join(",")).join("\n") + "\n"));
      if (rows.length < pageSize) controller.close();
    },
  });
}
