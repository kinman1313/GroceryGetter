/** Pure helpers for the Receipt Flex receipt, shared by the share page and the PNG card. */

/**
 * retailBasis says where the regular price came from: "store" (printed in the ad) and "history" (learned from the store's
 * own past prices) are the store's real prices; "typical" is our estimate, and its saving prints with "~".
 */
export type RetailBasis = "store" | "history" | "typical";
export type ReceiptLine = { label: string; qty: number; unitLabel: string | null; storeName: string; priceCents: number; retailCents: number; retailBasis: RetailBasis };

/** A saving measured against our typical-price estimate rather than the store's own prices. */
export const isEstimate = (basis: RetailBasis) => basis === "typical";

type ListItemLike = { label: string; qty: number; unitLabel: string | null; storeName: string | null; estPriceCents: number; retailPriceCents: number; checked: boolean; retailBasis?: RetailBasis | null };

/** The items a trip counted, using the same rule as completeTrip: checked items, or every item if none were checked; pantry items never count. */
export function receiptLines(items: ListItemLike[]): ReceiptLine[] {
  const notPantry = items.filter((i) => i.storeName !== "Pantry");
  const bought = notPantry.filter((i) => i.checked);
  return (bought.length ? bought : notPantry).map((i) => ({
    label: i.label, qty: i.qty, unitLabel: i.unitLabel, storeName: (i.storeName ?? "").split(" – ")[0] || "Any store",
    priceCents: i.estPriceCents, retailCents: Math.max(i.retailPriceCents, i.estPriceCents), retailBasis: i.retailBasis === "store" || i.retailBasis === "history" ? i.retailBasis : "typical",
  }));
}

/** True when any saving on the receipt is measured against an estimated regular price, so the total saving is approximate too. */
export const savingsEstimated = (lines: ReceiptLine[]) => lines.some((l) => l.retailCents > l.priceCents && isEstimate(l.retailBasis));

/** "~" before an amount measured against an estimated regular price. */
export const approx = (estimated: boolean) => (estimated ? "~" : "");

/** The lines worth showing when space is short: biggest savings first, then the priciest. */
export function topLines(lines: ReceiptLine[], n: number): ReceiptLine[] {
  return [...lines].sort((a, b) => (b.retailCents - b.priceCents) - (a.retailCents - a.priceCents) || b.priceCents - a.priceCents).slice(0, Math.max(0, n));
}

/** "$1,234.56" without the dollar sign for item columns, the way register tape prints it. */
export const tape = (cents: number) => (cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Uppercases and cuts a label to fit a fixed-width column. */
export function fit(text: string, width: number): string {
  const t = text.toUpperCase().replace(/\s+/g, " ").trim();
  return t.length <= width ? t : `${t.slice(0, Math.max(1, width - 1)).trimEnd()}.`;
}

/** Quantity prefix for a line: "2 @ " only when more than one package was bought. */
export const qtyPrefix = (qty: number) => (qty > 1 ? `${Number.isInteger(qty) ? qty : qty.toFixed(1)} @ ` : "");

/** Deterministic barcode bar widths (1–4 units, alternating bar/space) from the share slug, so the same trip always prints the same code. */
export function barcodeBars(seed: string, count = 46): number[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
    out.push(1 + (h % 4));
  }
  return out;
}
