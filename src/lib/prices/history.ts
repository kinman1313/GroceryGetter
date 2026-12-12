/**
 * Learning a store's regular price from its own past prices.
 *
 * Weekly ads mostly print sale prices, so a store's regular (shelf) price is usually missing. But a store's regular
 * price is at least as high as any price it has charged, so the highest price we have seen it charge for the same
 * product in the same size range is a conservative stand-in: savings measured against it are never overstated
 * relative to the true regular price. A regular price the store printed in an earlier ad is better still.
 *
 * Pure: no database. `src/lib/prices/store.ts` loads observations and records new ones.
 */

/** Weeks of history used. Older prices drift with inflation and stop describing the shelf today. */
export const HISTORY_WEEKS = 26;
/** Distinct earlier weeks needed before the highest price seen is trusted as a regular price. */
export const MIN_HISTORY_WEEKS = 3;
/** Package sizes compared must be within this factor of each other (unit prices fall as packages grow). */
export const SIZE_BAND = 1.5;

export type PriceObservation = {
  weekKey: string; // circular week start, YYYY-MM-DD
  pricePerUnitMicros: number; // effective $ per base unit × 1e6
  regularPerUnitMicros: number | null; // the store's printed regular price per unit, when the ad gave one
  packageQty: number | null;
  packageUnit: string | null;
  /** Where the price came from; "receipt" prices were paid at the register. */
  source?: string;
};

/** Receipt prices from at least this many shoppers' lines are needed before they alone set a regular price. */
export const MIN_RECEIPT_REGULARS = 2;

export type LearnedRegular = {
  micros: number; // regular $ per base unit × 1e6
  method: "printed" | "highest_seen";
  weeks: number; // distinct earlier weeks the estimate rests on
  lowestMicros: number; // lowest unit price seen in those weeks (for "best price in N weeks")
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const weekStartMs = (weekKey: string) => Date.parse(`${weekKey}T00:00:00Z`);

/** The earlier observations that describe the same product and size as `current`. */
export function comparableHistory(current: { weekKey: string; packageQty: number | null; packageUnit: string | null }, history: PriceObservation[]): PriceObservation[] {
  const now = weekStartMs(current.weekKey);
  const oldest = now - HISTORY_WEEKS * 7 * 86400000;
  return history.filter((o) => {
    const t = weekStartMs(o.weekKey);
    if (!(t < now && t >= oldest)) return false; // earlier weeks only: this week's price must not vouch for itself
    if (!(o.pricePerUnitMicros > 0) || o.packageUnit !== current.packageUnit) return false;
    if (current.packageQty && o.packageQty) {
      const r = o.packageQty / current.packageQty;
      if (r > SIZE_BAND || r < 1 / SIZE_BAND) return false;
    }
    return true;
  });
}

/**
 * The store's regular unit price learned from history, or null when the history is too thin or says this week's
 * price is not below it. Prefers regular prices the store printed in earlier ads; otherwise the highest weekly
 * price seen, after dropping outliers (likely mis-matched products or a different pack).
 */
export function learnRegularPrice(current: { weekKey: string; pricePerUnitMicros: number; packageQty: number | null; packageUnit: string | null }, history: PriceObservation[]): LearnedRegular | null {
  if (!(current.pricePerUnitMicros > 0)) return null;
  const obs = comparableHistory(current, history);
  if (!obs.length) return null;

  // One price per week: the best price that week (the same product can show up in several ads and ZIPs).
  const byWeek = new Map<string, number>();
  for (const o of obs) byWeek.set(o.weekKey, Math.min(byWeek.get(o.weekKey) ?? Infinity, o.pricePerUnitMicros));
  const weekly = [...byWeek.values()];
  const lowestMicros = Math.min(...weekly);

  let learned: LearnedRegular | null = null;
  // Regular prices the store printed (in an ad, or on a receipt under a discounted line), plus shelf prices paid at the
  // register on a receipt line with no discount (paid = regular). Receipts come from individual shoppers, so they
  // count only once at least two agree to be used on their own.
  const isPrinted = (o: PriceObservation) => o.regularPerUnitMicros != null
    && (o.regularPerUnitMicros > o.pricePerUnitMicros || (o.source === "receipt" && o.regularPerUnitMicros >= o.pricePerUnitMicros));
  let printedObs = obs.filter(isPrinted);
  if (printedObs.every((o) => o.source === "receipt") && printedObs.length < MIN_RECEIPT_REGULARS) printedObs = [];
  const printed = printedObs.sort((a, b) => (a.weekKey < b.weekKey ? 1 : -1)).slice(0, 6).map((o) => o.regularPerUnitMicros!);
  if (printed.length) {
    learned = { micros: Math.round(median(printed)), method: "printed", weeks: new Set(obs.map((o) => o.weekKey)).size, lowestMicros };
  } else if (weekly.length >= MIN_HISTORY_WEEKS) {
    const mid = median(weekly);
    const kept = weekly.filter((p) => p <= mid * 2.5);
    learned = { micros: Math.max(...kept), method: "highest_seen", weeks: weekly.length, lowestMicros };
  }
  if (!learned) return null;
  // Only a regular price above this week's means anything; and never beyond the 10× sanity cap used for printed prices.
  if (learned.micros <= current.pricePerUnitMicros || learned.micros > current.pricePerUnitMicros * 10) return null;
  return learned;
}

/** Package price (cents) for a learned unit price. */
export const regularPackageCents = (micros: number, packageQty: number) => Math.round((micros * packageQty) / 10_000);

/** Region used to pool history: the first three ZIP digits (a chain prices its stores in a metro area alike). */
export const priceRegion = (zip: string) => zip.slice(0, 3);
