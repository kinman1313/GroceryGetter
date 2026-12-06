import { env } from "@/lib/env";
import { fetchJson, mapLimit } from "@/lib/http";
import { CATALOG } from "@/data/catalog";
import { resolveChain } from "./chains";
import { currentCircularWeek, type Logger, type RawCircular, type RawCircularItem } from "./types";

/**
 * Kroger Developer API (https://developer.kroger.com): client-credentials token, location lookup
 * near a ZIP, and product search with live promo prices for all Kroger-family banners.
 */
const API = "https://api.kroger.com/v1";

type Token = { access_token: string; expires_in: number };
type Location = { locationId: string; chain: string; name: string; address: { addressLine1: string; city: string; state: string; zipCode: string }; geolocation: { latitude: number; longitude: number } };
type Product = {
  productId: string; upc: string; description: string; brand?: string; categories?: string[];
  items: { itemId: string; size?: string; price?: { regular: number; promo: number }; soldBy?: string }[];
  images?: { perspective: string; sizes: { size: string; url: string }[] }[];
};

let cachedToken: { token: string; exp: number } | null = null;

export async function krogerAppToken(): Promise<string> {
  if (cachedToken && cachedToken.exp > Date.now() + 30000) return cachedToken.token;
  const basic = Buffer.from(`${env.kroger.clientId}:${env.kroger.clientSecret}`).toString("base64");
  const res = await fetch(`${API}/connect/oauth2/token`, {
    method: "POST",
    headers: { authorization: `Basic ${basic}`, "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials&scope=product.compact",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Kroger token failed: HTTP ${res.status}`);
  const t = (await res.json()) as Token;
  cachedToken = { token: t.access_token, exp: Date.now() + t.expires_in * 1000 };
  return t.access_token;
}

export async function krogerLocationsNear(zip: string, radiusMiles: number): Promise<Location[]> {
  const token = await krogerAppToken();
  const data = await fetchJson<{ data: Location[] }>(`${API}/locations?filter.zipCode.near=${zip}&filter.radiusInMiles=${Math.ceil(radiusMiles)}&filter.limit=20`, {
    headers: { authorization: `Bearer ${token}` }, timeoutMs: 15000,
  });
  return data.data || [];
}

/** Search terms derived from the catalog: one concise query per canonical product. */
const SEARCH_TERMS = CATALOG.filter((c) => !["spices", "condiments", "vinegar_dressing"].includes(c.id)).map((c) => ({ id: c.id, term: c.synonyms[0] || c.name.split("(")[0].trim() }));

export async function fetchKrogerCirculars(zip: string, radiusMiles: number, log: Logger = () => {}): Promise<RawCircular[]> {
  if (!env.kroger.enabled) return [];
  const locations = await krogerLocationsNear(zip, radiusMiles);
  const byChain = new Map<string, Location>();
  for (const l of locations) if (!byChain.has(l.chain)) byChain.set(l.chain, l);
  log(`Kroger: ${locations.length} locations, ${byChain.size} banners near ${zip}`);
  const token = await krogerAppToken();
  const week = currentCircularWeek();
  const out: RawCircular[] = [];
  for (const loc of byChain.values()) {
    const items: RawCircularItem[] = [];
    await mapLimit(SEARCH_TERMS, 4, async ({ term }) => {
      try {
        const res = await fetchJson<{ data: Product[] }>(`${API}/products?filter.term=${encodeURIComponent(term)}&filter.locationId=${loc.locationId}&filter.limit=8`, {
          headers: { authorization: `Bearer ${token}` }, timeoutMs: 15000, retries: 1,
        });
        for (const p of res.data || []) {
          const it = p.items?.[0];
          if (!it?.price || !it.price.promo || it.price.promo >= it.price.regular) continue;
          const img = p.images?.find((i) => i.perspective === "front")?.sizes?.find((s) => s.size === "medium")?.url ?? null;
          items.push({
            externalId: `${loc.locationId}:${p.productId}`,
            name: `${p.brand ? p.brand + " " : ""}${p.description}${it.size ? `, ${it.size}` : ""}`,
            currentPrice: it.price.promo,
            originalPrice: it.price.regular,
            postPriceText: it.soldBy === "WEIGHT" ? "/lb with card" : "with card",
            prePriceText: null,
            saleStory: "Digital Deal",
            flippCategory: "Food Items",
            imageUrl: img,
          });
        }
      } catch (e) {
        log(`Kroger: ${term} @ ${loc.chain} failed: ${(e as Error).message}`);
      }
    });
    const chain = resolveChain(loc.chain);
    out.push({
      source: "kroger",
      externalId: `${loc.locationId}:${week.weekKey}`,
      chainLabel: chain.name,
      title: `${chain.name} Digital Deals`,
      validFrom: week.start,
      validTo: week.end,
      krogerLocationId: loc.locationId,
      items,
    });
    log(`Kroger: ${chain.name} – ${items.length} promo items`);
  }
  return out.filter((c) => c.items.length > 0);
}
