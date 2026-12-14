import type { BaseUnit } from "@/data/catalog";

export type ParsedSize = {
  qty: number; // in base unit
  unit: BaseUnit;
  raw: string;
  confidence: number; // 1 exact, lower for ranges / inferred
  rangeMin?: number;
  rangeMax?: number;
  /** Printed as a fraction of a pound or gallon ("1/3 lb patties"): the size of ONE piece, never the package. */
  perPiece?: boolean;
};

const WEIGHT: Record<string, number> = { oz: 1, ozs: 1, onz: 1, onza: 1, onzas: 1, ounce: 1, ounces: 1, libra: 16, libras: 16, lb: 16, lbs: 16, pound: 16, pounds: 16, g: 1 / 28.3495, gram: 1 / 28.3495, grams: 1 / 28.3495, kg: 35.274 };
const VOLUME: Record<string, number> = { floz: 1, fo: 1, "fl oz": 1, "fl. oz": 1, "fl.oz": 1, ml: 0.033814, l: 33.814, liter: 33.814, liters: 33.814, litre: 33.814, ltr: 33.814, gal: 128, gallon: 128, gallons: 128, qt: 32, quart: 32, quarts: 32, pt: 16, pint: 16, pints: 16 };
const COUNT: Record<string, number> = { ct: 1, count: 1, pk: 1, pack: 1, pc: 1, pcs: 1, piece: 1, pieces: 1, each: 1, ea: 1, dozen: 12, dz: 12, doz: 12, roll: 1, rolls: 1, bar: 1, bars: 1, cans: 1, bottles: 1, pods: 1, "k-cup": 1, "k-cups": 1, cups: 1, sticks: 1, slices: 1 };

const UNIT_RE = "(fl\\.? ?oz|floz|ounces?|onzas?|onz|ozs|oz|fo|libras?|lbs?|pounds?|kg|grams?|g|ml|liters?|litres?|ltr|l|gallons?|gal|quarts?|qt|pints?|pt|count|ct|pack|pk|pcs?|pieces?|dozen|doz|dz|each|ea|rolls?|bars?|cans|bottles|pods|k-cups?|cups|sticks|slices)";
const NUM = "(\\d+(?:[.,]\\d+)?)";
// e.g. "12 oz", "12-oz", "12oz", "4.4 - 13.1 oz", "4.4-13.1 oz.", "2 x 8 oz", "6/12 oz"
const SIZE_RE = new RegExp(`(?:${NUM}\\s*[x×/]\\s*)?${NUM}(?:\\s*(?:-|–|to)\\s*${NUM})?\\s*-?\\s*${UNIT_RE}\\b\\.?`, "gi");

function classify(unitRaw: string): { unit: BaseUnit; factor: number } | null {
  const u = unitRaw.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
  if (/^fl ?oz$|^floz$/.test(u)) return { unit: "floz", factor: 1 };
  if (u in WEIGHT) return { unit: "oz", factor: WEIGHT[u] };
  if (u in VOLUME) return { unit: "floz", factor: VOLUME[u] };
  if (u in COUNT) return { unit: "ct", factor: COUNT[u] };
  return null;
}

/** Extract every size mention from a product name. */
export function extractSizes(text: string): ParsedSize[] {
  const out: ParsedSize[] = [];
  const t = text.replace(/,/g, " ").replace(/½/g, ".5").replace(/¼/g, ".25").replace(/¾/g, ".75");
  for (const m of t.matchAll(SIZE_RE)) {
    const mult = m[1] ? parseFloat(m[1]) : 1;
    const a = parseFloat(m[2].replace(",", "."));
    const b = m[3] ? parseFloat(m[3].replace(",", ".")) : undefined;
    const cls = classify(m[4]);
    if (!cls || !Number.isFinite(a) || a <= 0) continue;
    // "l" and "g" are risky single letters: require a digit directly before or a space + digit (already) and not part of a word
    if (/^[lg]$/i.test(m[4])) {
      const after = t.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 1);
      if (/[a-z]/i.test(after)) continue;
    }
    // "1/3 lb" is a third of a pound, not 1 × 3 lb ("6/12 oz" stays 6 packs of 12 oz).
    if (m[1] && m[0].includes("/") && mult === 1 && Number.isInteger(a) && a >= 2 && a <= 8 && b == null && /^(lbs?|pounds?|gal|gallons?)$/i.test(m[4])) {
      out.push({ qty: (cls.factor / a), unit: cls.unit, raw: m[0].trim(), confidence: 0.95, perPiece: true });
      continue;
    }
    const base = b != null && b > a ? (a + b) / 2 : a;
    out.push({
      qty: base * cls.factor * mult,
      unit: cls.unit,
      raw: m[0].trim(),
      confidence: b != null ? 0.65 : mult > 1 ? 0.9 : 1,
      rangeMin: b != null ? a * cls.factor * mult : undefined,
      rangeMax: b != null ? b * cls.factor * mult : undefined,
    });
  }
  // word-only sizes
  if (/\bgallon\b/i.test(t) && !out.some((s) => s.unit === "floz")) out.push({ qty: /half[- ]gallon/i.test(t) ? 64 : 128, unit: "floz", raw: "gallon", confidence: 0.9 });
  if (/\bdozen\b/i.test(t) && !out.some((s) => s.unit === "ct")) out.push({ qty: /half[- ]dozen/i.test(t) ? 6 : 12, unit: "ct", raw: "dozen", confidence: 0.9 });
  return out;
}

const KNOWN_UNIT_WORDS = ["oz", "lb", "lbs", "ct", "gal", "qt", "pt", "ml", "kg", "pound", "pounds", "ounce", "ounces", "count", "pack", "liter", "gallon", "quart"];
/** Short words that sit next to a number and are one letter from a unit, but are not a size. */
const NEAR_BUT_NOT_A_UNIT = new Set(["or", "on", "of", "at", "up", "us", "no", "in", "to", "pm", "am", "pc", "pcs", "pkg", "ctn", "ea", "mg", "mm", "cm", "ft", "gb", "tb", "st", "nd", "rd", "th", "pts", "cts", "packs", "packed", "counts"]);
const editDistance = (a: string, b: string) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
/**
 * A number followed by a word that is a near-miss of a unit but not one we read ("5 ozz", "2 lbz"): the ad states a size we
 * cannot parse, so the typical package size must not be assumed in its place. Ordinary words ("90/10 grass-fed", "#1 russet",
 * "80 total") are not near-misses and never trigger this.
 */
export function unrecognizedSizeToken(text: string): string | null {
  const t = text.replace(/,/g, " ");
  for (const m of t.matchAll(/(?:^|[^a-z0-9.])(\d+(?:[.]\d+)?)\s*-?\s*([a-z]{2,7})\b/gi)) {
    const word = m[2].toLowerCase();
    if (NEAR_BUT_NOT_A_UNIT.has(word) || classify(word)) continue;
    if (KNOWN_UNIT_WORDS.some((u) => editDistance(word, u) <= 1)) return `${m[1]} ${m[2]}`;
  }
  return null;
}

/** Choose the best size for a canonical base unit, converting when sensible. */
/** Heaviest and lightest a single patty, link, nugget or fillet plausibly weighs: a weight that spreads into this range over the count is the package's TOTAL weight. */
export const PIECE_OZ_MIN = 0.4;
/** Below this a printed weight is more likely one piece than a whole package ("4 ct 6 oz" patties). */
export const MIN_TOTAL_OZ = 8;
export const PIECE_OZ_MAX = 24;

export function pickSize(sizes: ParsedSize[], wantUnit: BaseUnit, gramsPerBaseUnit: number, opts: { weightIsTotal?: boolean } = {}): ParsedSize | null {
  if (!sizes.length) return null;
  // Multipacks: "12 fl oz, 18-count" -> total volume = per-unit size × count.
  const multipack = (best: ParsedSize): ParsedSize => {
    if (wantUnit === "ct") return best;
    const count = sizes.find((s) => s.unit === "ct" && s.qty > 1 && s.qty <= 60 && /\b(ct|count|pk|pack|cans|bottles|pods|cups|pcs?|pieces?)\b/i.test(s.raw));
    // Meat and frozen entrees print the package's total weight beside the count ("8 ct, 2 lb patties" is 32 oz, not 256 oz).
    // When the weight spread over the count is a believable single piece, the weight is the total.
    if (count && opts.weightIsTotal && wantUnit === "oz" && best.unit === "oz" && !best.perPiece && best.qty >= MIN_TOTAL_OZ && best.qty / count.qty >= PIECE_OZ_MIN && best.qty / count.qty <= PIECE_OZ_MAX) return best;
    if (count && best.qty * count.qty <= 2000) return { ...best, qty: best.qty * count.qty, raw: `${best.raw} × ${count.raw}`, confidence: best.confidence * 0.85 };
    return best;
  };
  const exact = sizes.filter((s) => s.unit === wantUnit);
  if (exact.length) return multipack(exact.sort((a, b) => b.confidence - a.confidence)[0]);
  // oz <-> floz are frequently conflated on flyers ("64 oz" milk, "12 oz cans"). Treat as same magnitude.
  if (wantUnit === "floz" || wantUnit === "oz") {
    const alt = sizes.find((s) => s.unit === (wantUnit === "floz" ? "oz" : "floz"));
    if (alt) return multipack({ ...alt, unit: wantUnit, confidence: alt.confidence * 0.9 });
    const ct = sizes.find((s) => s.unit === "ct");
    if (ct) return null; // count-only sizing for a weight item: unknown weight
  }
  if (wantUnit === "ct") {
    const w = sizes.find((s) => s.unit === "oz");
    if (w && gramsPerBaseUnit > 0) {
      const grams = w.qty * 28.3495;
      return { qty: Math.max(1, Math.round(grams / gramsPerBaseUnit)), unit: "ct", raw: w.raw, confidence: w.confidence * 0.6 };
    }
  }
  return null;
}

export const unitLabel = (unit: BaseUnit | string | null | undefined) => (unit === "floz" ? "fl oz" : unit === "ct" ? "ct" : "oz");

/** Format a base-unit quantity in friendly terms: 24 oz -> "1.5 lb", 128 floz -> "1 gal". */
export function fmtQty(qty: number, unit: BaseUnit | string | null | undefined): string {
  if (unit === "oz") {
    if (qty >= 16) return `${trim(qty / 16)} lb`;
    return `${trim(qty)} oz`;
  }
  if (unit === "floz") {
    if (qty >= 128 && qty % 32 === 0) return `${trim(qty / 128)} gal`;
    if (qty >= 32 && qty % 32 === 0) return `${trim(qty / 32)} qt`;
    return `${trim(qty)} fl oz`;
  }
  return `${trim(qty)} ct`;
}
const trim = (n: number) => (Math.round(n * 100) / 100).toString();
