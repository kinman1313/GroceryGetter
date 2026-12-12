/**
 * Turning a scanned receipt into price-history rows: real prices paid at the register, which is the one source we
 * have for stores that publish no prices (ALDI, Trader Joe's, most independents) and the best evidence of a
 * store's regular shelf price anywhere (a line with no discount was sold at its regular price).
 *
 * A line is recorded only when we can stand behind its unit price:
 *  - the receipt read cleanly (its items add up to its subtotal, within 15%),
 *  - it was bought in the last 60 days,
 *  - it matched a catalog product with confidence, and its package size is known (stated on the receipt, sold by
 *    weight, or the planned deal's size when the planned sale price was paid),
 *  - its unit price is within a plausible band of the typical price (a misread "13.48" for "3.48" is dropped).
 * Pure: no database. src/lib/services/receipts.ts writes the rows.
 */
import { CATALOG_BY_ID } from "@/data/catalog";
import { normalizeDeal } from "@/lib/normalize";
import { observationFor } from "@/lib/prices/store";
import { priceRegion } from "@/lib/prices/history";
import type { schema } from "@/db";
import { paidCents, type ParsedReceipt } from "./parse";
import type { Reconciliation } from "./reconcile";

export const RECEIPT_PRICE_MAX_AGE_DAYS = 60;
/** Unit price must be within this factor of the typical U.S. price. */
const PLAUSIBLE = { low: 0.15, high: 4 };

export type ReceiptPriceContext = {
  receiptId: string; chainSlug: string; chainName: string; zip: string; now?: number;
  /** Size text of the list item each line bought (e.g. "16 oz"), from the planned deal. */
  plannedSize?: Map<number, string>;
};

type Row = typeof schema.priceObservations.$inferInsert;

export function receiptObservations(receipt: ParsedReceipt, recon: Reconciliation, ctx: ReceiptPriceContext): Row[] {
  const now = ctx.now ?? Date.now();
  if (recon.quality !== "exact" && recon.quality !== "close") return [];
  if (!/^\d{5}$/.test(ctx.zip)) return [];
  const when = receipt.purchasedAt ?? now;
  if (when > now + 2 * 86400000 || when < now - RECEIPT_PRICE_MAX_AGE_DAYS * 86400000) return [];
  const rows: Row[] = [];
  for (const line of recon.lines) {
    const it = receipt.items[line.index];
    if (!line.isFood || !line.canonicalId || line.matchConfidence < 0.5) continue;
    const paid = paidCents(it);
    if (paid <= 0) continue;
    const perLb = it.weightLb != null && it.weightLb > 0;
    const perPkgPaid = perLb ? paid / it.weightLb! : paid / Math.max(1, it.qty);
    const perPkgRegular = it.discountCents > 0 ? (perLb ? it.priceCents / it.weightLb! : it.priceCents / Math.max(1, it.qty)) : null;
    const nameWithSize = (extra?: string | null) => [it.name, extra].filter(Boolean).join(" ");
    let n = normalizeDeal({ name: nameWithSize(), currentPrice: perPkgPaid / 100, postPriceText: perLb ? "/lb" : null, originalPrice: perPkgRegular != null ? perPkgRegular / 100 : null });
    const planned = ctx.plannedSize?.get(line.index);
    if (n.notes.includes("size assumed") && planned) {
      n = normalizeDeal({ name: nameWithSize(planned), currentPrice: perPkgPaid / 100, originalPrice: perPkgRegular != null ? perPkgRegular / 100 : null });
    }
    if (n.canonicalId !== line.canonicalId || n.notes.includes("size assumed") || n.pricePerUnitMicros == null || !n.packageQty || !n.packageUnit || n.priceCents == null) continue;
    const c = CATALOG_BY_ID[n.canonicalId];
    const ratio = n.pricePerUnitMicros / 1e6 / c.baselinePricePerUnit;
    if (!(ratio >= PLAUSIBLE.low && ratio <= PLAUSIBLE.high)) continue;
    const row = observationFor({
      source: "receipt", externalId: `${ctx.receiptId}:${line.index}`, zip: ctx.zip, chainSlug: ctx.chainSlug, chainName: ctx.chainName,
      rawName: it.raw.slice(0, 160), rawPriceText: (paid / 100).toFixed(2), canonicalId: n.canonicalId, matchConfidence: n.matchConfidence,
      dealType: it.discountCents > 0 ? "save_amount" : "regular", priceCents: n.priceCents, originalPriceCents: n.originalPriceCents,
      qtyRequired: 1, packageQty: n.packageQty, packageUnit: n.packageUnit, pricePerUnitMicros: n.pricePerUnitMicros,
      conditions: { loyaltyRequired: false }, validFrom: when, validTo: when, isFood: true,
    }, now);
    // Paid at full price: that is the shelf (regular) price itself.
    if (it.discountCents === 0) row.regularPerUnitMicros = n.pricePerUnitMicros;
    row.region = priceRegion(ctx.zip);
    rows.push(row);
  }
  return rows;
}
