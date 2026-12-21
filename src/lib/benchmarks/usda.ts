import { fetchJson } from "@/lib/http";
import { CATALOG_BY_ID } from "@/data/catalog";
import { matchCanonical } from "@/lib/normalize/match";
import { extractSizes, pickSize } from "@/lib/normalize/units";
import type { BenchmarkRow } from "./types";

/**
 * USDA AMS Market News weekly retail reports: the average ADVERTISED (sale) price of items featured in supermarket ads,
 * from the MyMarketNews (MARS) API. Auth is the account's API key as the basic-auth user name with an empty password.
 *
 * Default reports (slug IDs, override with USDA_RETAIL_REPORTS):
 * - 3324 National Retail Report - Specialty Crops (FVWRETAIL): fruit and vegetables
 * - 3228 Weekly Retail Beef Feature Activity
 * - 2757 Weekly Retail Egg Feature Activity
 *
 * The printed reports carry, per region: section, quality, price unit, item, environment (conventional / organic),
 * condition, stores, price range and weighted average. MARS returns the same data as JSON rows, but its field names
 * are not published in a place this code could check, so rows are read by trying the likely spellings of each field
 * (wtd_avg_price, weighted_avg, ...). `npm run benchmarks -- --source=usda --inspect` prints the real keys of one row;
 * add any spelling that is missing to FIELD below.
 */
const MARS = "https://marsapi.ams.usda.gov/services/v1.2/reports";

const FIELD = {
  commodity: ["commodity", "commodity_name"],
  variety: ["variety", "item", "item_description", "cut", "description"],
  section: ["section", "category"],
  unit: ["price_unit", "unit", "package", "pkg", "unit_of_sale"],
  price: ["wtd_avg_price", "weighted_avg_price", "wtd_avg", "weighted_avg", "weighted_average", "weighted_average_price", "avg_price", "average_price"],
  stores: ["stores", "store_count", "number_of_stores", "num_stores", "outlets", "number_of_ads", "ads", "ad_count", "store_cnt"],
  region: ["region", "region_name", "location", "area"],
  date: ["report_end_date", "report_date", "published_date", "end_date", "report_begin_date"],
  environment: ["environment", "organic", "production_method", "conventional_organic"],
} as const;

const keyOf = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");

/** First present, non-empty value among a field's spellings (keys compared without case or punctuation). */
export function pick(row: Record<string, unknown>, names: readonly string[]): unknown {
  const byKey = new Map(Object.entries(row).map(([k, v]) => [keyOf(k), v]));
  for (const n of names) {
    const v = byKey.get(keyOf(n));
    if (v != null && v !== "") return v;
  }
  return null;
}

const num = (v: unknown): number | null => {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[$,]/g, "").trim());
  return Number.isFinite(n) ? n : null;
};

/** Every object row anywhere under a "results" array, so one or all report sections can be read alike. */
export function collectRows(json: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(json)) {
    for (const x of json) collectRows(x, out);
  } else if (json && typeof json === "object") {
    for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
      if (keyOf(k) === "results" && Array.isArray(v)) {
        for (const r of v) if (r && typeof r === "object" && !Array.isArray(r)) out.push(r as Record<string, unknown>);
      } else if (v && typeof v === "object") collectRows(v, out);
    }
  }
  return out;
}

/** "MM/DD/YYYY" or ISO → "YYYY-MM-DD"; null when unreadable. */
export function isoDate(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (us) return `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : null;
}

/**
 * How many of the product's base units one published price buys: "per lb" for an ounce item is 16, "each" for a count
 * item is 1, "3 lb bag" is 48, "dozen" is 12. Null when the unit cannot be converted exactly (an "each" price for a
 * product we price by weight, a head of something we count).
 */
export function baseUnitsFor(unitText: string, canonicalId: string): number | null {
  const item = CATALOG_BY_ID[canonicalId];
  if (!item) return null;
  const u = unitText.toLowerCase().replace(/\s+/g, " ").trim();
  if (/^(per )?(lb|lbs|pound)\.?$/.test(u)) return item.baseUnit === "oz" ? 16 : null;
  if (/^(per )?(each|ea)\.?$/.test(u)) return item.baseUnit === "ct" ? 1 : null;
  // "dozen", "per pint", "per 12 oz": drop "per", and read a unit with no number as one of it ("1 dozen").
  const bare = u.replace(/^per\s+/, "");
  const size = pickSize(extractSizes(/^\d/.test(bare) ? bare : `1 ${bare}`), item.baseUnit, item.gramsPerBaseUnit);
  if (!size || size.qty <= 0 || size.confidence < 0.8) return null;
  // A count converted from a weight (a bag of N lb read as "count") is too rough for a benchmark.
  if (item.baseUnit === "ct" && /\b(lbs?|oz|pounds?|ounces?)\b/i.test(size.raw)) return null;
  return size.qty;
}

export type UsdaParsed = { rows: BenchmarkRow[]; seen: number; skipped: { organic: number; unmatched: number; unit: number; price: number } };

/**
 * Report rows → one national advertised-price benchmark per catalog product and report week: a national row when the
 * report has one, otherwise the store-weighted average of the regional rows. Organic rows are left out (the catalog
 * prices conventional products), and so is every row that does not match a catalog product with confidence ≥ 0.7.
 */
export function parseUsdaReport(json: unknown, slug: string, fetchedAt = Date.now()): UsdaParsed {
  const raw = collectRows(json);
  const skipped = { organic: 0, unmatched: 0, unit: 0, price: 0 };
  type Acc = { canonicalId: string; week: string; national: { sum: number; w: number }; regional: { sum: number; w: number }; stores: number; items: Set<string>; unit: string; price: number };
  const acc = new Map<string, Acc>();
  for (const r of raw) {
    const env = String(pick(r, FIELD.environment) ?? "").toLowerCase();
    if (env.includes("organic") && !env.includes("conventional")) { skipped.organic++; continue; }
    const price = num(pick(r, FIELD.price));
    if (price == null || price <= 0) { skipped.price++; continue; }
    const name = [pick(r, FIELD.commodity), pick(r, FIELD.variety)].filter((x) => x != null && String(x).trim()).map(String).join(" ").trim()
      || String(pick(r, FIELD.section) ?? "").trim();
    // Report names read "Beef Ground Beef 90%" or "Apples Gala": match them the way we match ad text.
    const match = name ? matchCanonical(name, { threshold: 0.7 }) : null;
    if (!match) { skipped.unmatched++; continue; }
    const unitText = String(pick(r, FIELD.unit) ?? "").trim();
    const per = unitText ? baseUnitsFor(unitText, match.item.id) : null;
    if (per == null) { skipped.unit++; continue; }
    const week = isoDate(pick(r, FIELD.date)) ?? new Date(fetchedAt).toISOString().slice(0, 10);
    const stores = Math.max(1, num(pick(r, FIELD.stores)) ?? 1);
    const micros = (price / per) * 1_000_000;
    const key = `${match.item.id}|${week}`;
    let a = acc.get(key);
    if (!a) acc.set(key, (a = { canonicalId: match.item.id, week, national: { sum: 0, w: 0 }, regional: { sum: 0, w: 0 }, stores: 0, items: new Set(), unit: unitText, price }));
    const isNational = /^\s*(national|united states|u\.?s\.?)(\b|\s|$)/i.test(String(pick(r, FIELD.region) ?? ""));
    const bucket = isNational ? a.national : a.regional;
    bucket.sum += micros * stores;
    bucket.w += stores;
    a.stores += stores;
    a.items.add(name);
  }
  const rows: BenchmarkRow[] = [];
  for (const a of acc.values()) {
    const b = a.national.w > 0 ? a.national : a.regional;
    if (b.w <= 0) continue;
    rows.push({
      source: "usda",
      kind: "advertised",
      seriesId: `usda:${slug}:${a.canonicalId}`,
      canonicalId: a.canonicalId,
      region: "national",
      period: a.week,
      pricePerUnitMicros: Math.round(b.sum / b.w),
      rawPrice: a.price,
      rawUnit: a.unit,
      rawItem: [...a.items].slice(0, 3).join("; ").slice(0, 200),
      sampleSize: Math.round(b.w),
      fetchedAt,
    });
  }
  return { rows, seen: raw.length, skipped };
}

const authHeader = (apiKey: string) => `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`;

/** The latest release of one report, all sections. */
export async function fetchUsdaReport(slug: string, apiKey: string): Promise<unknown> {
  return fetchJson<unknown>(`${MARS}/${encodeURIComponent(slug)}?lastReports=1&allSections=true`, {
    headers: { authorization: authHeader(apiKey) },
    timeoutMs: 45000,
    retries: 2,
  });
}

export async function fetchUsda(slugs: string[], apiKey: string): Promise<{ rows: BenchmarkRow[]; log: string[] }> {
  const rows: BenchmarkRow[] = [];
  const log: string[] = [];
  for (const slug of slugs) {
    try {
      const parsed = parseUsdaReport(await fetchUsdaReport(slug, apiKey), slug);
      rows.push(...parsed.rows);
      log.push(`USDA ${slug}: ${parsed.seen} rows read, ${parsed.rows.length} benchmarks (skipped ${parsed.skipped.unmatched} unmatched, ${parsed.skipped.unit} unit, ${parsed.skipped.price} no price, ${parsed.skipped.organic} organic)`);
    } catch (e) {
      log.push(`USDA ${slug}: failed (${(e as Error).message})`);
    }
  }
  return { rows, log };
}
