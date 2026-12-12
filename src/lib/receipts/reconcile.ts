/**
 * Lining a receipt up against the household's shopping list: which list items were bought, what was bought that
 * wasn't planned, what was paid, and how much was saved, with every saving tied to a basis.
 *
 * Savings bases, strongest first:
 *  - "receipt": the store printed the discount on this line (card savings, coupons). The regular price is the
 *    line's own printed price. Exact.
 *  - "store" / "history": the item came from a deal on the list whose regular price was printed in the ad or
 *    learned from that store's own past prices, and the receipt shows the sale price was paid. Exact.
 *  - "typical": the same, but the regular price is our typical U.S. price. Shown with "~".
 *  - none: no saving claimed. A line we can't vouch for counts at what was paid.
 * When the receipt prints a "you saved" total bigger than the discounts we could tie to lines, the printed total is
 * used and nothing is added from the list: some of the list's sale prices are already inside it, and counting both
 * would double count.
 *
 * Pure: no database.
 */
import { matchCanonical, isLikelyNonFood } from "@/lib/normalize";
import { paidCents, readQuality, type ParsedReceipt } from "./parse";

export type SavingsBasis = "receipt" | "store" | "history" | "typical";
export const isExactBasis = (b: SavingsBasis | null) => b === "receipt" || b === "store" || b === "history";

export type ListItemLike = {
  id: string; canonicalId: string | null; label: string; qty: number; estPriceCents: number; retailPriceCents: number;
  retailBasis: "store" | "history" | "typical" | null; storeName: string | null; checked: boolean;
};

export type ReconciledLine = {
  index: number; raw: string; name: string; qty: number; weightLb: number | null; isFood: boolean;
  canonicalId: string | null; matchConfidence: number;
  /** The list item this line bought, if any. */
  listItemId: string | null;
  paidCents: number;
  /** Regular price for what this line bought; equals paidCents when no saving is claimed. */
  regularCents: number;
  basis: SavingsBasis | null;
};

export type Reconciliation = {
  lines: ReconciledLine[];
  /** What the receipt says was paid, tax included (falls back to the items when no total was read). */
  totalCents: number;
  itemsCents: number;
  taxCents: number;
  savingsCents: number;
  /** Part of savingsCents measured against the store's own prices (printed on the receipt, in its ad, or learned). */
  exactSavingsCents: number;
  /** Part of savingsCents measured against typical U.S. prices ("~"). */
  estimatedSavingsCents: number;
  /** The receipt's own "you saved" total was used for the store's savings. */
  usedPrintedTotal: boolean;
  plan: { itemsBought: number; itemsOnList: number; plannedCents: number; paidCents: number };
  unplanned: { count: number; cents: number };
  /** List items (not pantry) that no receipt line matched. */
  notBought: string[];
  quality: ReturnType<typeof readQuality>["quality"];
};

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z ]+/g, " ").split(/\s+/).filter((w) => w.length >= 3).map((w) => w.replace(/(es|s)$/, "")));
function similarity(a: string, b: string) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}

/** Match a receipt line's name to a catalog product. */
export function productFor(name: string): { canonicalId: string | null; confidence: number; isFood: boolean } {
  if (isLikelyNonFood(name)) return { canonicalId: null, confidence: 0, isFood: false };
  const m = matchCanonical(name, { threshold: 0.5 });
  return { canonicalId: m?.item.id ?? null, confidence: m?.confidence ?? 0, isFood: true };
}

export function reconcile(receipt: ParsedReceipt, listItems: ListItemLike[]): Reconciliation {
  const shop = listItems.filter((i) => i.storeName !== "Pantry");
  const used = new Map<string, number>(); // list item id → receipt lines matched to it
  const q = readQuality(receipt);

  const lines: ReconciledLine[] = receipt.items.map((it, index) => {
    const p = productFor(it.name);
    const isFood = it.isFood && p.isFood;
    // Prefer a list item of the same product that no earlier line took; else a close name match.
    let best: ListItemLike | null = null;
    if (isFood) {
      const same = p.canonicalId ? shop.filter((i) => i.canonicalId === p.canonicalId) : [];
      best = same.find((i) => !used.has(i.id)) ?? same[0] ?? null;
      if (!best) {
        let score = 0;
        for (const i of shop) { const s = similarity(i.label, it.name); if (s > score && s >= 0.6) { score = s; best = i; } }
      }
    }
    if (best) used.set(best.id, (used.get(best.id) ?? 0) + 1);
    const paid = paidCents(it);
    return {
      index, raw: it.raw, name: it.name, qty: it.qty, weightLb: it.weightLb, isFood, canonicalId: p.canonicalId, matchConfidence: p.confidence,
      listItemId: best?.id ?? null, paidCents: paid, regularCents: paid, basis: null,
    };
  });

  const byId = new Map(shop.map((i) => [i.id, i]));
  const lineDiscounts = receipt.items.reduce((s, i) => s + Math.min(i.discountCents, i.priceCents), 0);
  const usedPrintedTotal = receipt.printedSavingsCents != null && receipt.printedSavingsCents > lineDiscounts + 1;

  for (const l of lines) {
    const it = receipt.items[l.index];
    if (it.discountCents > 0) { l.regularCents = it.priceCents; l.basis = "receipt"; continue; }
    if (usedPrintedTotal || !l.listItemId) continue;
    const li = byId.get(l.listItemId)!;
    if (!(li.retailPriceCents > li.estPriceCents) || li.estPriceCents <= 0 || l.paidCents <= 0) continue;
    // The planned sale price held (paid within ±30% of plan per package): the deal's regular price applies in the same ratio.
    // Outside that band the sale didn't apply or a different size was bought, and no saving is claimed.
    const perPkgPlanned = li.estPriceCents / Math.max(1, li.qty);
    const perPkgPaid = l.weightLb ? l.paidCents : l.paidCents / Math.max(1, l.qty);
    if (!l.weightLb && (perPkgPaid > perPkgPlanned * 1.3 || perPkgPaid < perPkgPlanned * 0.7)) continue;
    l.regularCents = Math.round(l.paidCents * (li.retailPriceCents / li.estPriceCents));
    l.basis = li.retailBasis ?? "typical";
  }

  const sum = (f: (l: ReconciledLine) => number, xs = lines) => xs.reduce((s, l) => s + f(l), 0);
  const saved = (l: ReconciledLine) => Math.max(0, l.regularCents - l.paidCents);
  const lineExact = sum((l) => (isExactBasis(l.basis) ? saved(l) : 0));
  const exactSavingsCents = usedPrintedTotal ? receipt.printedSavingsCents! : lineExact;
  const estimatedSavingsCents = usedPrintedTotal ? 0 : sum((l) => (l.basis === "typical" ? saved(l) : 0));
  const itemsCents = sum((l) => l.paidCents);
  const taxCents = receipt.taxCents ?? 0;
  const totalCents = receipt.totalCents ?? (receipt.subtotalCents != null ? receipt.subtotalCents + taxCents : itemsCents + taxCents);

  const matched = shop.filter((i) => used.has(i.id));
  const planned = lines.filter((l) => l.listItemId);
  const unplanned = lines.filter((l) => !l.listItemId);
  return {
    lines, totalCents, itemsCents, taxCents,
    savingsCents: exactSavingsCents + estimatedSavingsCents, exactSavingsCents, estimatedSavingsCents, usedPrintedTotal,
    plan: { itemsBought: matched.length, itemsOnList: shop.length, plannedCents: matched.reduce((s, i) => s + i.estPriceCents, 0), paidCents: sum((l) => l.paidCents, planned) },
    unplanned: { count: unplanned.length, cents: sum((l) => l.paidCents, unplanned) },
    notBought: shop.filter((i) => !used.has(i.id) && !i.checked).map((i) => i.id),
    quality: q.quality,
  };
}
