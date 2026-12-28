import { createPrivateKey, createSign, type KeyObject } from "node:crypto";
import { env } from "@/lib/env";
import { fetchJson, mapLimit } from "@/lib/http";
import { haversineMiles } from "@/lib/geo";
import { getDb } from "@/db";
import { CATALOG } from "@/data/catalog";
import { chainBySlug } from "./chains";
import { upsertStore } from "./stores";
import type { GeoPoint } from "./geocode";
import type { Logger, RawCircular, RawCircularItem } from "./types";

/**
 * Walmart Affiliate API (walmart.io, https://walmart.io/apidocs/affiliates): signed GET requests for the store locator
 * and product search. This is Walmart's own sanctioned feed for affiliates; walmart.com is never scraped.
 *
 * What it gives us, and the rules that come with it (Walmart affiliate terms, affiliates.walmart.com/terms):
 * - Prices are walmart.com prices for the item, not a particular store's shelf tag. Shoppers are told the price on
 *   Walmart.com governs, and a store's price can differ.
 * - Price information must be no more than 24 hours old, so every Walmart price row expires 24 hours after it was
 *   fetched (validTo) and plans never use an expired one.
 * - No price tracking or price alerts on Walmart products: Walmart prices are never written to price_observations
 *   (our price history) and never go into the weekly deals email.
 */
const API = "https://developer.api.walmart.com/api-proxy/service/affil/product/v2";

/** Walmart's freshness rule: product information must be updated within 24 hours. */
export const WALMART_PRICE_TTL_MS = 24 * 3600 * 1000;

/* ---------------------------------- signing ---------------------------------- */

/**
 * Accepts the private key as Walmart's key generator and Vercel env vars tend to hold it: a PEM (real newlines or
 * literal "\n"), a base64-encoded PEM, or base64 DER (PKCS#8, which is what walmart.io's instructions produce).
 */
export function parseWalmartPrivateKey(raw: string): KeyObject {
  const text = raw.trim().replace(/\\n/g, "\n");
  if (!text) throw new Error("WALMART_PRIVATE_KEY is empty");
  if (text.includes("-----BEGIN")) return createPrivateKey(text);
  const decoded = Buffer.from(text.replace(/\s+/g, ""), "base64");
  const asText = decoded.toString("utf8");
  if (asText.includes("-----BEGIN")) return createPrivateKey(asText);
  try {
    return createPrivateKey({ key: decoded, format: "der", type: "pkcs8" });
  } catch {
    return createPrivateKey({ key: decoded, format: "der", type: "pkcs1" });
  }
}

let cachedKey: { raw: string; key: KeyObject } | null = null;
function signingKey(): KeyObject {
  const raw = env.walmartApi.privateKey;
  if (cachedKey?.raw !== raw) cachedKey = { raw, key: parseWalmartPrivateKey(raw) };
  return cachedKey.key;
}

/**
 * The four headers every affiliate call needs. The signature is RSA-SHA256 (PKCS#1 v1.5) over
 * "<consumerId>\n<timestamp ms>\n<keyVersion>\n", trailing newline included, base64-encoded.
 */
export function walmartAuthHeaders(cfg: { consumerId: string; keyVersion: string; key: KeyObject }, now = Date.now()): Record<string, string> {
  const ts = String(now);
  const signer = createSign("RSA-SHA256");
  signer.update(`${cfg.consumerId}\n${ts}\n${cfg.keyVersion}\n`);
  signer.end();
  return {
    "WM_CONSUMER.ID": cfg.consumerId,
    "WM_CONSUMER.INTIMESTAMP": ts,
    "WM_SEC.KEY_VERSION": cfg.keyVersion,
    "WM_SEC.AUTH_SIGNATURE": signer.sign(cfg.key, "base64"),
  };
}

async function walmartGet<T>(path: string, params: Record<string, string | number | undefined>): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const headers = walmartAuthHeaders({ consumerId: env.walmartApi.consumerId, keyVersion: env.walmartApi.keyVersion, key: signingKey() });
  return fetchJson<T>(`${API}/${path}?${qs}`, { headers, timeoutMs: 15000, retries: 1 });
}

/** Impact publisher ID, passed so the links Walmart returns (add-to-cart, product pages) are attributed to us. */
function publisherId(): string | undefined {
  return /^\d+$/.test(env.walmart.affiliateId) ? env.walmart.affiliateId : undefined;
}

/* ---------------------------------- stores ----------------------------------- */

export type WalmartStoreApi = { no: number; name?: string; country?: string; coordinates?: [number, number]; streetAddress?: string; city?: string; stateProvCode?: string; zip?: string; phoneNumber?: string };
export type WalmartStore = { no: number; name: string; lat: number; lng: number; address: string | null; city: string | null; state: string | null; zip: string | null; distanceMiles: number };

/** "WM Supercenter" → "Walmart Supercenter", "Neighborhood Market" → "Walmart Neighborhood Market". */
export function walmartStoreName(raw: string | undefined): string {
  const s = (raw || "").replace(/\bWM\b/g, "Walmart").replace(/\s+/g, " ").trim();
  if (!s) return "Walmart";
  return /walmart/i.test(s) ? s : `Walmart ${s}`;
}

/** Walmart stores from the store locator that sell groceries and lie within the radius, nearest first. */
export function walmartStoresWithin(raw: WalmartStoreApi[], center: { lat: number; lng: number }, radiusMiles: number): WalmartStore[] {
  const out: WalmartStore[] = [];
  for (const s of raw || []) {
    if (!s || typeof s.no !== "number" || !Array.isArray(s.coordinates) || s.coordinates.length < 2) continue;
    if (s.country && s.country !== "US") continue;
    const [lng, lat] = s.coordinates.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const name = walmartStoreName(s.name);
    // Pharmacies, fuel stations and pickup-only points do not sell a week of groceries.
    if (/pharmacy|fuel|gas station|pickup point|tire|optical/i.test(name)) continue;
    const distanceMiles = haversineMiles(center.lat, center.lng, lat, lng);
    if (distanceMiles > radiusMiles + 0.5) continue;
    out.push({ no: s.no, name, lat, lng, address: s.streetAddress || null, city: s.city || null, state: s.stateProvCode || null, zip: s.zip?.slice(0, 5) || null, distanceMiles });
  }
  return out.sort((a, b) => a.distanceMiles - b.distanceMiles);
}

export async function walmartStoresNear(center: GeoPoint, radiusMiles: number): Promise<WalmartStore[]> {
  const res = await walmartGet<WalmartStoreApi[] | { stores?: WalmartStoreApi[] }>("stores", { zip: center.zip });
  const list = Array.isArray(res) ? res : res?.stores ?? [];
  return walmartStoresWithin(list, center, radiusMiles);
}

/** Saves the stores with their exact location so plans show the real distance and address. */
export async function saveWalmartStores(stores: WalmartStore[]) {
  const db = await getDb();
  const chain = chainBySlug("walmart")!;
  for (const s of stores) {
    await upsertStore(db, {
      chainSlug: chain.slug, chainName: chain.name, name: `${s.name}${s.address ? ` – ${s.address}` : ""}`,
      address: s.address, city: s.city, state: s.state, zip: s.zip, lat: s.lat, lng: s.lng, locationPrecision: "exact",
      source: "walmart", externalId: `walmart:${s.no}`, loyaltyProgram: chain.loyaltyProgram, active: true, updatedAt: Date.now(),
    });
  }
}

/* ---------------------------------- products --------------------------------- */

/** One product from the affiliate Search API. Only the fields we read; every one may be missing. */
export type WalmartItemApi = {
  itemId?: number | string; name?: string; brandName?: string; salePrice?: number | string; msrp?: number; wasPrice?: number | string;
  size?: string; upc?: string; categoryPath?: string; stock?: string; offerType?: string; availableOnline?: boolean;
  marketplace?: boolean; sellerInfo?: string; rollBack?: boolean; clearance?: boolean; specialBuy?: boolean;
  mediumImage?: string; thumbnailImage?: string; productUrl?: string; productTrackingUrl?: string; affiliateAddToCartUrl?: string;
};

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(/[$,]/g, "")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** True when the name already carries a package size ("12 oz", "2 lb", "18 ct"). */
const HAS_SIZE = /\d\s*(?:-\s*\d+(?:\.\d+)?\s*)?(?:oz|ounces?|fl\.?\s*oz|lbs?|pounds?|ct|count|pk|pack|gal|gallons?|qt|quarts?|pt|pints?|l|liters?|ml|g|grams?|kg|dozen|each)\b/i;

/**
 * Turns one search result into an ad-style item for the normal deal pipeline, or null when it is not a grocery Walmart
 * itself sells in stores at a usable price. The regular price is Walmart's own "was" price when the API gives one;
 * MSRP is a manufacturer's list price, not Walmart's, so it is never used as a regular price.
 */
export function walmartItemToRaw(it: WalmartItemApi): RawCircularItem | null {
  if (!it || it.itemId == null || !it.name) return null;
  const price = num(it.salePrice);
  if (price == null) return null;
  if (it.stock && !/^(available|limited supply|limited)$/i.test(it.stock.trim())) return null;
  if (it.offerType && /^ONLINE_ONLY$/i.test(it.offerType)) return null; // not on store shelves
  if (it.marketplace === true || (it.sellerInfo && !/walmart/i.test(it.sellerInfo))) return null; // third-party sellers
  if (it.categoryPath && !/^food\b/i.test(it.categoryPath.trim())) return null;

  const base = it.name.replace(/\s+/g, " ").trim();
  const name = it.size && !HAS_SIZE.test(base) ? `${base}, ${it.size.trim()}` : base;
  const onSale = it.rollBack === true || it.clearance === true;
  const was = num(it.wasPrice);
  const perLb = /(?:\bper\s*lb\b|\/\s*lb\b)/i.test(name);
  return {
    externalId: String(it.itemId),
    name,
    currentPrice: price,
    originalPrice: was != null && was > price ? was : null,
    prePriceText: null,
    postPriceText: perLb ? "/lb" : null,
    saleStory: it.rollBack ? "Rollback" : it.clearance ? "Clearance" : "Everyday price",
    flippCategory: "Food Items",
    imageUrl: it.mediumImage || it.thumbnailImage || null,
    everyday: !onSale,
  };
}

/** One search per catalog product, the same terms the Kroger pull uses. */
export const WALMART_SEARCH_TERMS = CATALOG.filter((c) => !["spices", "condiments", "vinegar_dressing"].includes(c.id)).map((c) => ({ id: c.id, term: c.synonyms[0] || c.name.split("(")[0].trim() }));

/**
 * Walmart.com prices are the same for every ZIP, so one pull serves every ZIP refreshed in the next few hours (the
 * weekly cron refreshes many ZIPs at once). Well inside the 24-hour rule: rows still expire 24h after this pull.
 */
const PRODUCT_CACHE_MS = 6 * 3600 * 1000;
let productCache: { at: number; items: Promise<RawCircularItem[]> } | null = null;

export function clearWalmartCache() {
  productCache = null;
}

async function pullProducts(log: Logger): Promise<RawCircularItem[]> {
  const seen = new Map<string, RawCircularItem>();
  let failures = 0;
  let lastError = "";
  const category = env.walmartApi.foodCategoryId;
  await mapLimit(WALMART_SEARCH_TERMS, 3, async ({ term }) => {
    try {
      const res = await walmartGet<{ items?: WalmartItemApi[] }>("search", { query: term, categoryId: category || undefined, numItems: 15, publisherId: publisherId() });
      for (const it of res.items ?? []) {
        const raw = walmartItemToRaw(it);
        if (raw && !seen.has(raw.externalId)) seen.set(raw.externalId, raw);
      }
    } catch (e) {
      failures++;
      lastError = (e as Error).message;
      if (failures <= 3) log(`Walmart: search "${term}" failed: ${lastError}`);
    }
  });
  if (failures === WALMART_SEARCH_TERMS.length) throw new Error(`every Walmart search failed (${lastError})`);
  log(`Walmart: ${seen.size} grocery products priced from ${WALMART_SEARCH_TERMS.length} searches${failures ? `, ${failures} failed` : ""}`);
  return [...seen.values()];
}

async function walmartProducts(log: Logger, now: number): Promise<RawCircularItem[]> {
  if (productCache && now - productCache.at < PRODUCT_CACHE_MS) {
    log("Walmart: reusing this process's product prices from the last few hours");
    return productCache.items;
  }
  const items = pullProducts(log);
  productCache = { at: now, items };
  items.catch(() => { if (productCache?.items === items) productCache = null; });
  return items;
}

export type WalmartPull = { circulars: RawCircular[]; stores: WalmartStore[] };

/**
 * Walmart prices for a ZIP: nothing when no Walmart is within the radius (a plan should never send a shopper to a
 * store that isn't there). Otherwise one "circular" holding every matched grocery product at its current price,
 * valid for 24 hours from now.
 */
export async function fetchWalmart(center: GeoPoint, radiusMiles: number, log: Logger = () => {}, now = Date.now()): Promise<WalmartPull> {
  if (!env.walmartApi.enabled) return { circulars: [], stores: [] };
  const stores = await walmartStoresNear(center, radiusMiles);
  if (!stores.length) {
    log(`Walmart: no store within ${radiusMiles} mi of ${center.zip}`);
    return { circulars: [], stores: [] };
  }
  log(`Walmart: ${stores.length} store(s) within ${radiusMiles} mi, nearest ${stores[0].name} (${stores[0].distanceMiles.toFixed(1)} mi)`);
  const items = await walmartProducts(log, now);
  const validTo = now + WALMART_PRICE_TTL_MS;
  const circular: RawCircular = {
    source: "walmart",
    externalId: `walmart:${new Date(now).toISOString().slice(0, 10)}`,
    chainLabel: "Walmart",
    title: "Walmart prices (Walmart.com)",
    validFrom: now,
    validTo,
    items: items.map((i) => ({ ...i, validFrom: now, validTo })),
  };
  return { circulars: items.length ? [circular] : [], stores };
}
