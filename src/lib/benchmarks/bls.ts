import { fetchJson } from "@/lib/http";
import { ALL_BLS_AREAS, type BlsArea } from "./regions";
import type { BenchmarkRow } from "./types";

/**
 * BLS CPI average retail prices (survey "AP"). Series IDs are "APU" + 4-character area + 6-character item, e.g.
 * APU0000708111 = U.S. city average, eggs, grade A, large, per dozen. Item codes and names come from
 * https://download.bls.gov/pub/time.series/ap/ap.item.
 *
 * Only clean matches are mapped: the same product in a unit we can convert exactly. Cuts that differ from the catalog
 * product (bone-in chuck roast vs our boneless roast, bone-in sirloin) and produce sold per head or each (lettuce,
 * celery, cucumbers, bell peppers) are left out on purpose: a wrong typical price is worse than none.
 */
export type BlsItem = {
  code: string;
  canonicalId: string;
  /** How many of the catalog product's base units the BLS price is quoted for (per lb = 16 oz, per dozen = 12 ct). */
  perBaseUnits: number;
  unit: string;
  name: string;
};

export const BLS_ITEMS: BlsItem[] = [
  { code: "701111", canonicalId: "flour", perBaseUnits: 16, unit: "per lb", name: "Flour, white, all purpose" },
  { code: "701312", canonicalId: "rice", perBaseUnits: 16, unit: "per lb", name: "Rice, white, long grain, uncooked" },
  { code: "701322", canonicalId: "pasta", perBaseUnits: 16, unit: "per lb", name: "Spaghetti and macaroni" },
  { code: "702111", canonicalId: "bread", perBaseUnits: 16, unit: "per lb", name: "Bread, white, pan" },
  { code: "703112", canonicalId: "ground_beef", perBaseUnits: 16, unit: "per lb", name: "Ground beef, 100% beef" },
  { code: "704111", canonicalId: "bacon", perBaseUnits: 16, unit: "per lb", name: "Bacon, sliced" },
  { code: "704211", canonicalId: "pork_chops", perBaseUnits: 16, unit: "per lb", name: "Chops, center cut, bone-in" },
  { code: "706111", canonicalId: "whole_chicken", perBaseUnits: 16, unit: "per lb", name: "Chicken, fresh, whole" },
  { code: "706212", canonicalId: "chicken_drumsticks", perBaseUnits: 16, unit: "per lb", name: "Chicken legs, bone-in" },
  { code: "FF1101", canonicalId: "chicken_breast", perBaseUnits: 16, unit: "per lb", name: "Chicken breast, boneless" },
  { code: "708111", canonicalId: "eggs", perBaseUnits: 12, unit: "per doz.", name: "Eggs, grade A, large" },
  { code: "709112", canonicalId: "milk", perBaseUnits: 128, unit: "per gal.", name: "Milk, fresh, whole, fortified" },
  { code: "710111", canonicalId: "butter", perBaseUnits: 16, unit: "per lb", name: "Butter, salted, grade AA, stick" },
  { code: "710212", canonicalId: "cheddar", perBaseUnits: 16, unit: "per lb", name: "Cheddar cheese, natural" },
  { code: "710411", canonicalId: "ice_cream", perBaseUnits: 64, unit: "per 1/2 gal.", name: "Ice cream, prepackaged, bulk, regular" },
  { code: "711111", canonicalId: "apples", perBaseUnits: 16, unit: "per lb", name: "Apples, Red Delicious" },
  { code: "711211", canonicalId: "bananas", perBaseUnits: 16, unit: "per lb", name: "Bananas" },
  { code: "711311", canonicalId: "citrus", perBaseUnits: 16, unit: "per lb", name: "Oranges, Navel" },
  { code: "711415", canonicalId: "berries", perBaseUnits: 12, unit: "per 12 oz.", name: "Strawberries, dry pint" },
  { code: "711417", canonicalId: "grapes", perBaseUnits: 16, unit: "per lb", name: "Grapes, Thompson Seedless" },
  { code: "712112", canonicalId: "potatoes", perBaseUnits: 16, unit: "per lb", name: "Potatoes, white" },
  { code: "712311", canonicalId: "tomatoes", perBaseUnits: 16, unit: "per lb", name: "Tomatoes, field grown" },
  { code: "712403", canonicalId: "carrots", perBaseUnits: 16, unit: "per lb", name: "Carrots, short trimmed and topped" },
  { code: "712404", canonicalId: "onions", perBaseUnits: 16, unit: "per lb", name: "Onions, dry yellow" },
  { code: "712412", canonicalId: "broccoli", perBaseUnits: 16, unit: "per lb", name: "Broccoli" },
  { code: "714111", canonicalId: "frozen_potatoes", perBaseUnits: 16, unit: "per lb", name: "Potatoes, frozen, French fried" },
  { code: "714233", canonicalId: "dry_beans_lentils", perBaseUnits: 16, unit: "per lb", name: "Beans, dried, any type, all sizes" },
  { code: "715211", canonicalId: "sugar", perBaseUnits: 16, unit: "per lb", name: "Sugar, white, all sizes" },
  { code: "716141", canonicalId: "peanut_butter", perBaseUnits: 16, unit: "per lb", name: "Peanut butter, creamy, all sizes" },
  { code: "717311", canonicalId: "coffee", perBaseUnits: 16, unit: "per lb", name: "Coffee, 100%, ground roast, all sizes" },
];

const ITEM_BY_CODE = new Map(BLS_ITEMS.map((i) => [i.code, i]));

export const blsSeriesId = (area: BlsArea, code: string) => `APU${area}${code}`;

/** Every series we ask for: each mapped item in the U.S. average and the four regions (absent ones come back empty). */
export function blsSeriesIds(areas: BlsArea[] = ALL_BLS_AREAS): string[] {
  return areas.flatMap((a) => BLS_ITEMS.map((i) => blsSeriesId(a, i.code)));
}

/** Splits a series ID back into area and item; null for anything that is not one of ours. */
export function parseSeriesId(id: string): { area: BlsArea; item: BlsItem } | null {
  const m = /^APU([0-9A-Z]{4})([0-9A-Z]{6})$/.exec(id);
  if (!m) return null;
  const item = ITEM_BY_CODE.get(m[2]);
  return item ? { area: m[1] as BlsArea, item } : null;
}

export type BlsResponse = {
  status: string;
  message?: string[];
  Results?: { series?: { seriesID: string; data?: { year: string; period: string; periodName?: string; value: string }[] }[] };
};

/**
 * The latest published month of each series, as benchmark rows. Annual averages (M13), missing values ("-") and
 * non-positive numbers are skipped.
 */
export function parseBlsResponse(res: BlsResponse, fetchedAt = Date.now()): BenchmarkRow[] {
  const out: BenchmarkRow[] = [];
  for (const s of res.Results?.series ?? []) {
    const parsed = parseSeriesId(s.seriesID);
    if (!parsed) continue;
    const monthly = (s.data ?? [])
      .filter((d) => /^M(0[1-9]|1[0-2])$/.test(d.period))
      .map((d) => ({ period: `${d.year}-${d.period.slice(1)}`, value: Number(d.value) }))
      .filter((d) => Number.isFinite(d.value) && d.value > 0)
      .sort((a, b) => b.period.localeCompare(a.period));
    const latest = monthly[0];
    if (!latest) continue;
    out.push({
      source: "bls",
      kind: "average",
      seriesId: s.seriesID,
      canonicalId: parsed.item.canonicalId,
      region: parsed.area,
      period: latest.period,
      pricePerUnitMicros: Math.round((latest.value / parsed.item.perBaseUnits) * 1_000_000),
      rawPrice: latest.value,
      rawUnit: parsed.item.unit,
      rawItem: parsed.item.name,
      sampleSize: null,
      fetchedAt,
    });
  }
  return out;
}

const BLS_URL = "https://api.bls.gov/publicAPI/v2/timeseries/data/";
/** BLS v2 accepts up to 50 series per request for registered keys. */
export const BLS_BATCH = 50;

/** Fetch the current and previous year for every mapped series, in batches of 50. */
export async function fetchBls(apiKey: string, now = new Date()): Promise<{ rows: BenchmarkRow[]; messages: string[] }> {
  const ids = blsSeriesIds();
  const endyear = String(now.getUTCFullYear());
  const startyear = String(now.getUTCFullYear() - 1);
  const rows: BenchmarkRow[] = [];
  const messages: string[] = [];
  for (let i = 0; i < ids.length; i += BLS_BATCH) {
    const res = await fetchJson<BlsResponse>(BLS_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seriesid: ids.slice(i, i + BLS_BATCH), startyear, endyear, registrationkey: apiKey }),
      timeoutMs: 30000,
      retries: 2,
    });
    if (res.status !== "REQUEST_SUCCEEDED") throw new Error(`BLS: ${res.status}${res.message?.length ? `: ${res.message.join("; ")}` : ""}`);
    // Messages name series that do not exist for a region; that is expected and only kept for the log.
    if (res.message?.length) messages.push(...res.message);
    rows.push(...parseBlsResponse(res));
  }
  return { rows, messages };
}
