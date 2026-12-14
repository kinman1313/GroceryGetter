import { eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import { CATALOG_BY_ID } from "@/data/catalog";
import { extractSizes, pickSize, unrecognizedSizeToken } from "@/lib/normalize/units";
import { matchCanonical, isLikelyNonFood } from "@/lib/normalize/match";
import { weightIsTotalFor } from "@/lib/normalize";

type Obs = typeof schema.priceObservations.$inferSelect;
export type ObsPatch = Partial<Pick<Obs, "canonicalId" | "matchConfidence" | "packageQty" | "packageUnit" | "pricePerUnitMicros" | "regularPerUnitMicros">>;
export type Reprocessed = { patch: ObsPatch; reasons: string[] } | null;

const differs = (a: number | null, b: number | null) => (a == null) !== (b == null) || (a != null && b != null && Math.abs(a - b) > Math.max(1e-6, Math.abs(a) * 0.005));

/**
 * Re-derive what normalization gets from a stored price's own text (name + printed price), using today's matcher and size reader.
 * Only the derived fields change: the raw name, printed price text, prices, dates and week stay exactly as recorded, and no row is ever removed.
 * A size is only changed when the name itself states one; a size we cannot read from the name is left as it was.
 */
export function reprocessObservation(row: Obs): Reprocessed {
  const patch: ObsPatch = {};
  const reasons: string[] = [];
  const nonFood = isLikelyNonFood(row.rawName, null);
  const match = nonFood ? null : matchCanonical(row.rawName);
  const newId = match?.item.id ?? null;
  if (newId !== row.canonicalId) {
    patch.canonicalId = newId;
    patch.matchConfidence = match ? Math.round(match.confidence * 1000) / 1000 : 0;
    reasons.push(newId ? `rematched ${row.canonicalId ?? "none"} -> ${newId}` : `no longer matches ${row.canonicalId}`);
  }
  const item = newId ? CATALOG_BY_ID[newId] : null;
  if (!item || row.priceCents == null || row.priceCents <= 0) return Object.keys(patch).length ? { patch, reasons } : null;

  let qty: number | null = null;
  let unit: string | null = null;
  if (row.dealType === "per_lb" && item.baseUnit === "oz") { qty = 16; unit = "oz"; }
  else {
    const size = pickSize(extractSizes(row.rawName), item.baseUnit, item.gramsPerBaseUnit, { weightIsTotal: weightIsTotalFor(item, row.rawName) });
    if (size && !unrecognizedSizeToken(row.rawName)) { qty = size.qty; unit = size.unit; }
    else if (!size && unrecognizedSizeToken(row.rawName) && row.packageQty != null && Math.abs(row.packageQty - item.typicalPackageQty) < 1e-6) {
      // A typical size was assumed for a name that states a size we cannot read: the unit price was invented.
      patch.packageQty = null; patch.packageUnit = null; patch.pricePerUnitMicros = null; patch.regularPerUnitMicros = null;
      reasons.push("size assumed for an unreadable size");
    }
  }
  if (qty != null && unit != null && qty > 0) {
    const q = Math.round(qty * 1000) / 1000;
    const perUnit = Math.round((row.priceCents / 100 / q) * 1_000_000);
    const regular = row.originalPriceCents != null && row.originalPriceCents > 0 ? Math.round((row.originalPriceCents / 100 / q) * 1_000_000) : null;
    if (differs(row.packageQty, q) || row.packageUnit !== unit) {
      patch.packageQty = q; patch.packageUnit = unit; reasons.push(`size ${row.packageQty ?? "?"} ${row.packageUnit ?? ""} -> ${q} ${unit}`.replace("  ", " "));
    }
    if (differs(row.pricePerUnitMicros, perUnit)) patch.pricePerUnitMicros = perUnit;
    if (differs(row.regularPerUnitMicros, regular)) patch.regularPerUnitMicros = regular;
  }
  return Object.keys(patch).length ? { patch, reasons } : null;
}

export type ReprocessSummary = { scanned: number; changed: number; byReason: Record<string, number>; samples: { id: string; rawName: string; reasons: string[] }[] };

/** Walk every stored price and re-derive it. Dry run unless apply is true. Never deletes. */
export async function reprocessObservations(opts: { apply: boolean; batch?: number; db?: DB; onProgress?: (scanned: number, changed: number) => void } = { apply: false }): Promise<ReprocessSummary> {
  const db = opts.db ?? (await getDb());
  const batch = opts.batch ?? 500;
  const summary: ReprocessSummary = { scanned: 0, changed: 0, byReason: {}, samples: [] };
  for (let offset = 0; ; offset += batch) {
    const rows = await db.select().from(schema.priceObservations).orderBy(schema.priceObservations.id).limit(batch).offset(offset);
    if (!rows.length) break;
    for (const row of rows) {
      summary.scanned++;
      const r = reprocessObservation(row);
      if (!r) continue;
      summary.changed++;
      for (const reason of r.reasons) { const key = reason.replace(/[\d.]+/g, "#").replace(/(rematched|no longer matches) \S+( -> \S+)?/, "$1"); summary.byReason[key] = (summary.byReason[key] ?? 0) + 1; }
      if (summary.samples.length < 25) summary.samples.push({ id: row.id, rawName: row.rawName, reasons: r.reasons });
      if (opts.apply) await db.update(schema.priceObservations).set(r.patch).where(eq(schema.priceObservations.id, row.id));
    }
    opts.onProgress?.(summary.scanned, summary.changed);
    if (rows.length < batch) break;
  }
  return summary;
}
