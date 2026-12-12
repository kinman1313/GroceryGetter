import { fetchJson, mapLimit } from "@/lib/http";
import { normalizeDeal, extractSizes } from "@/lib/normalize";
import { resolveChain, isNonGroceryMerchant } from "./chains";
import type { Logger, RawCircular, RawCircularItem } from "./types";

/**
 * Flipp powers the digital circulars of most US grocers. Its public flyer endpoints return the
 * same JSON the retailer "weekly ad" widgets render, keyed by ZIP (JSON interception, no HTML
 * scraping). We only touch grocery-category flyers.
 */
const BASE = "https://backflipp.wishabi.com/flipp";

export type FlippFlyer = {
  id: number; flyer_run_id: number; merchant: string; merchant_id: number; name: string; valid_from: string; valid_to: string;
  categories?: string[]; merchant_logo?: string; postal_code?: string;
};
type FlippItem = {
  id: number; flyer_id: number; name: string | null; current_price: number | string | null; original_price?: number | string | null;
  pre_price_text?: string | null; post_price_text?: string | null; sale_story?: string | null; merchant_name?: string; merchant_id?: number;
  valid_from?: string; valid_to?: string; clean_image_url?: string | null; image_url?: string | null; _L1?: string | null; _L2?: string | null; disclaimer_text?: string | null;
};

const GROCERY_CATEGORY = /groceries|grocery|supermarket|food/i;

export async function fetchFlippFlyers(zip: string): Promise<FlippFlyer[]> {
  const data = await fetchJson<{ flyers: FlippFlyer[] }>(`${BASE}/flyers?locale=en-us&postal_code=${zip}`, { timeoutMs: 20000, retries: 2 });
  return data.flyers || [];
}

/** The search endpoint caps at 200 items and ignores paging, so large flyers are swept with category terms. */
const SWEEP_TERMS = ["chicken", "beef", "pork", "fish", "cheese", "milk", "eggs", "yogurt", "bread", "fruit", "vegetable", "frozen", "cereal", "pasta", "rice", "juice", "snack", "coffee", "sauce", "beans"];

export async function fetchFlippItems(flyerId: number, zip: string): Promise<FlippItem[]> {
  const query = async (q: string) => {
    const data = await fetchJson<{ items: FlippItem[] }>(`${BASE}/items/search?locale=en-us&postal_code=${zip}&q=${encodeURIComponent(q)}&flyer_ids=${flyerId}&limit=200`, { timeoutMs: 25000, retries: 2 });
    return data.items || [];
  };
  const base = await query("");
  if (base.length < 200) return base;
  const seen = new Map<number, FlippItem>(base.map((i) => [i.id, i]));
  const extra = await mapLimit(SWEEP_TERMS, 4, (t) => query(t).catch(() => [] as FlippItem[]));
  for (const list of extra) for (const it of list) if (!seen.has(it.id)) seen.set(it.id, it);
  return [...seen.values()];
}

const num = (v: number | string | null | undefined): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : null;
};

/** Most flyers a ZIP pulls, and how many concurrent runs one merchant may contribute (main ad + specialty ad). */
export const MAX_FLYERS = 32;
export const MAX_FLYERS_PER_MERCHANT = 3;

/** Grocery-capable merchants: Flipp files some grocers' ads under other categories (Sam's Club, a second Kroger ad). */
const isGroceryFlyer = (f: FlippFlyer) => (f.categories || []).some((c) => GROCERY_CATEGORY.test(c));
const isKnownGrocer = (merchant: string) => {
  const chain = resolveChain(merchant);
  return chain.patterns.length > 0 && !/dollar|cvs|walgreens/.test(chain.slug);
};

/**
 * Choose which flyers to pull for a ZIP. Retailers publish several runs at once: the main weekly ad, specialty ads
 * (a Hispanic or holiday ad, a "Big Book"), and next week's early preview. Every run that is live now is kept (up to
 * MAX_FLYERS_PER_MERCHANT); a preview is used only when nothing from that merchant is live yet.
 */
export function selectFlyers(flyers: FlippFlyer[], now = Date.now(), maxFlyers = MAX_FLYERS): FlippFlyer[] {
  const eligible = flyers.filter((f) => !isNonGroceryMerchant(f.merchant) && (isGroceryFlyer(f) || isKnownGrocer(f.merchant)));
  const byMerchant = new Map<number, FlippFlyer[]>();
  for (const f of eligible) {
    const to = Date.parse(f.valid_to);
    if (Number.isFinite(to) && to < now - 86400000) continue;
    const list = byMerchant.get(f.merchant_id) ?? [];
    if (!list.some((x) => x.id === f.id)) list.push(f);
    byMerchant.set(f.merchant_id, list);
  }
  const picked: FlippFlyer[][] = [];
  for (const list of byMerchant.values()) {
    const started = list.filter((f) => !(Date.parse(f.valid_from) > now));
    const live = started.filter((f) => !(Date.parse(f.valid_to) < now));
    const pool = live.length ? live : started.length ? started.slice(0, 1)
      : [...list].sort((a, b) => Date.parse(a.valid_from) - Date.parse(b.valid_from)).slice(0, 1);
    // Grocery-category runs first, then the one ending latest (the current week's ad over last week's stragglers).
    pool.sort((a, b) => Number(isGroceryFlyer(b)) - Number(isGroceryFlyer(a)) || Date.parse(b.valid_to) - Date.parse(a.valid_to));
    picked.push(pool.slice(0, MAX_FLYERS_PER_MERCHANT));
  }
  // Real grocers first; dollar stores / pharmacies only fill leftover slots. Each merchant's main ad is taken before
  // any merchant's second ad.
  const rank = (f: FlippFlyer) => {
    const chain = resolveChain(f.merchant);
    if (/dollar|cvs|walgreens|family_dollar/.test(chain.slug)) return 2;
    return isGroceryFlyer(f) ? 0 : 1;
  };
  picked.sort((a, b) => rank(a[0]) - rank(b[0]));
  const out: FlippFlyer[] = [];
  for (let round = 0; round < MAX_FLYERS_PER_MERCHANT && out.length < maxFlyers; round++) {
    for (const list of picked) if (list[round] && out.length < maxFlyers) out.push(list[round]);
  }
  return out;
}

/** Pull every grocery circular for a ZIP as raw items ready for normalization. */
export async function fetchFlippCirculars(zip: string, opts: { maxFlyers?: number; log?: Logger } = {}): Promise<RawCircular[]> {
  const log = opts.log ?? (() => {});
  const now = Date.now();
  const flyers = await fetchFlippFlyers(zip);
  const chosen = selectFlyers(flyers, now, opts.maxFlyers ?? MAX_FLYERS);
  log(`Flipp: ${flyers.length} flyers for ${zip}, ${chosen.length} grocery flyers from ${new Set(chosen.map((f) => f.merchant_id)).size} merchants selected`);

  const circulars = await mapLimit(chosen, 4, async (f): Promise<RawCircular | null> => {
    try {
      const items = await fetchFlippItems(f.id, zip);
      const chain = resolveChain(f.merchant);
      const validFrom = Date.parse(f.valid_from) || now;
      const validTo = Date.parse(f.valid_to) || now + 6 * 86400000;
      const rawItems: RawCircularItem[] = items
        .filter((it) => it.name)
        .map((it) => ({
          externalId: String(it.id),
          name: it.name as string,
          currentPrice: num(it.current_price),
          originalPrice: num(it.original_price),
          prePriceText: it.pre_price_text ?? null,
          postPriceText: it.post_price_text ?? null,
          saleStory: it.sale_story ?? null,
          disclaimer: it.disclaimer_text ?? null,
          flippCategory: it._L2 ?? it._L1 ?? null,
          imageUrl: it.clean_image_url || it.image_url || null,
          validFrom: it.valid_from ? Date.parse(it.valid_from) : null,
          validTo: it.valid_to ? Date.parse(it.valid_to) : null,
        }));
      log(`Flipp: ${chain.name} – ${rawItems.length} items`);
      return { source: "flipp", externalId: String(f.id), chainLabel: f.merchant, title: f.name, validFrom, validTo, logoUrl: f.merchant_logo ?? null, flippMerchantId: f.merchant_id, items: rawItems };
    } catch (e) {
      log(`Flipp: failed to load ${f.merchant}: ${(e as Error).message}`);
      return null;
    }
  });
  return dedupeAcrossFlyers(circulars.filter((c): c is RawCircular => Boolean(c) && c!.items.length > 0));
}

/** The same item often runs in a merchant's main ad and its specialty ad: keep it once (first flyer wins). */
export function dedupeAcrossFlyers(circulars: RawCircular[]): RawCircular[] {
  const seen = new Map<string, Set<string>>();
  const out: RawCircular[] = [];
  for (const c of circulars) {
    const key = String(c.flippMerchantId ?? resolveChain(c.chainLabel).slug);
    const keys = seen.get(key) ?? new Set<string>();
    seen.set(key, keys);
    const items = c.items.filter((it) => {
      const k = `${it.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}|${it.currentPrice ?? ""}|${it.prePriceText ?? ""}`;
      if (keys.has(k)) return false;
      keys.add(k);
      return true;
    });
    if (items.length) out.push({ ...c, items });
  }
  return out;
}

/** Most item-detail lookups one ingestion makes, and how long it may spend on them. */
export const SIZE_LOOKUP_MAX = 900;
export const SIZE_LOOKUP_BUDGET_MS = 45000;

/** Keep the size-bearing part of an item's fine print, without promo boilerplate. */
export function cleanFinePrint(description: string | null | undefined): string {
  const d = (description || "").replace(/\s+/g, " ").trim();
  if (!d || !extractSizes(d.replace(/\$\s*\d+(?:\.\d+)?/g, " ")).length) return "";
  return d.slice(0, 160);
}

/** Items whose name matched a catalog product but states no package size: the ones fine print can fix. */
export const needsSize = (it: RawCircularItem) => {
  if (it.sizeText != null) return false;
  const n = normalizeDeal(it);
  return !n.skip && n.isFood && n.canonicalId != null && n.notes.includes("size assumed");
};

/**
 * Fill `sizeText` from each item's Flipp detail record (its "description": "12-16 oz, Select Varieties"), for items
 * that need a size. `known` holds fine print already looked up (from earlier ingestions); "" means none was found.
 * Bounded by count and time so a big ZIP cannot stall ingestion. Returns how many items were looked up.
 */
export async function enrichFlippSizes(circulars: RawCircular[], known: Map<string, string>, opts: { max?: number; budgetMs?: number; log?: Logger } = {}): Promise<{ looked: number; found: number; cached: number }> {
  const todo: RawCircularItem[] = [];
  let cached = 0;
  for (const c of circulars) {
    if (c.source !== "flipp") continue;
    for (const it of c.items) {
      const k = known.get(it.externalId);
      if (k != null) { if (it.sizeText == null) { it.sizeText = k; cached++; } continue; }
      if (needsSize(it)) todo.push(it);
    }
  }
  const max = opts.max ?? SIZE_LOOKUP_MAX;
  const deadline = Date.now() + (opts.budgetMs ?? SIZE_LOOKUP_BUDGET_MS);
  const batch = todo.slice(0, max);
  let looked = 0, found = 0;
  await mapLimit(batch, 8, async (it) => {
    if (Date.now() > deadline) return;
    try {
      const data = await fetchJson<{ item?: { description?: string | null } }>(`${BASE}/items/${encodeURIComponent(it.externalId)}`, { timeoutMs: 8000, retries: 0 });
      looked++;
      it.sizeText = cleanFinePrint(data.item?.description);
      if (it.sizeText) found++;
    } catch {
      // Leave sizeText unset so a later ingestion tries again.
    }
  });
  opts.log?.(`Flipp: package sizes from fine print for ${found} of ${looked} items looked up (${cached} already known, ${Math.max(0, todo.length - looked)} left for later)`);
  return { looked, found, cached };
}
