import { fetchJson, mapLimit } from "@/lib/http";
import { resolveChain, isNonGroceryMerchant } from "./chains";
import type { Logger, RawCircular, RawCircularItem } from "./types";

/**
 * Flipp powers the digital circulars of most US grocers. Its public flyer endpoints return the
 * same JSON the retailer "weekly ad" widgets render, keyed by ZIP (JSON interception, no HTML
 * scraping). We only touch grocery-category flyers.
 */
const BASE = "https://backflipp.wishabi.com/flipp";

type FlippFlyer = {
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

/** Pull every grocery circular for a ZIP as raw items ready for normalization. */
export async function fetchFlippCirculars(zip: string, opts: { maxFlyers?: number; log?: Logger } = {}): Promise<RawCircular[]> {
  const log = opts.log ?? (() => {});
  const flyers = await fetchFlippFlyers(zip);
  const grocery = flyers.filter((f) => (f.categories || []).some((c) => GROCERY_CATEGORY.test(c)) && !isNonGroceryMerchant(f.merchant));
  // One flyer per merchant (retailers publish overlapping "early preview" + "this week" runs); prefer the one valid now.
  const now = Date.now();
  const byMerchant = new Map<number, FlippFlyer>();
  for (const f of grocery) {
    const from = Date.parse(f.valid_from), to = Date.parse(f.valid_to);
    if (Number.isFinite(to) && to < now - 86400000) continue;
    const prev = byMerchant.get(f.merchant_id);
    const live = Number.isFinite(from) && from <= now;
    const prevLive = prev ? Date.parse(prev.valid_from) <= now : false;
    if (!prev || (live && !prevLive) || (live === prevLive && Date.parse(f.valid_to) > Date.parse(prev.valid_to))) byMerchant.set(f.merchant_id, f);
  }
  // Real grocers first; dollar stores / pharmacies only fill leftover slots.
  const rank = (f: FlippFlyer) => {
    const chain = resolveChain(f.merchant);
    if (/dollar|cvs|walgreens|family_dollar/.test(chain.slug)) return 2;
    return chain.patterns.length ? 0 : 1;
  };
  const chosen = [...byMerchant.values()].sort((a, b) => rank(a) - rank(b)).slice(0, opts.maxFlyers ?? 16);
  log(`Flipp: ${flyers.length} flyers for ${zip}, ${grocery.length} grocery, ${chosen.length} merchants selected`);

  const circulars = await mapLimit(chosen, 3, async (f): Promise<RawCircular | null> => {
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
  return circulars.filter((c): c is RawCircular => Boolean(c) && c!.items.length > 0);
}
