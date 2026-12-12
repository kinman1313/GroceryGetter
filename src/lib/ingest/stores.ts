import { and, eq, gte, lte } from "drizzle-orm";
import { env } from "@/lib/env";
import { getDb, schema } from "@/db";
import { fetchJson } from "@/lib/http";
import { boundingBox, haversineMiles } from "@/lib/geo";
import { newId } from "@/lib/ids";
import { resolveChain, isNonGroceryMerchant, type ChainInfo } from "./chains";
import type { GeoPoint } from "./geocode";
import type { Store } from "@/db/schema";

type NominatimPlace = {
  place_id: number; osm_type: string; osm_id: number; lat: string; lon: string; name?: string; display_name: string; type?: string;
  address?: { shop?: string; house_number?: string; road?: string; city?: string; town?: string; village?: string; suburb?: string; state?: string; postcode?: string };
};

const SKIP_PLACE = /gas|fuel|liquor|wine|spirits|vape|smoke|pharmacy only|pet|auto|hardware|convenience/i;

const NOMINATIM_GAP_MS = 1100; // Nominatim usage policy: at most 1 request per second
let nominatimQueue: Promise<void> = Promise.resolve();
let nominatimLast = 0;

/**
 * Waits for this process's next Nominatim slot. Shared by every ingestion running here (the cron
 * refreshes several ZIPs at once, and background refreshes can overlap), so together they stay at 1 req/s.
 */
export function nominatimSlot(): Promise<void> {
  const slot = nominatimQueue.then(async () => {
    const wait = nominatimLast + NOMINATIM_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    nominatimLast = Date.now();
  });
  nominatimQueue = slot;
  return slot;
}

/** Discover physical grocery stores near a point via OpenStreetMap (Nominatim, bounded search). */
export async function discoverOsmStores(center: GeoPoint, radiusMiles: number, log: (m: string) => void = () => {}): Promise<Store[]> {
  const box = boundingBox(center.lat, center.lng, radiusMiles);
  const viewbox = `${box.minLng},${box.maxLat},${box.maxLng},${box.minLat}`;
  const found = new Map<string, NominatimPlace>();
  for (const q of ["supermarket", "grocery store"]) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&bounded=1&limit=50&viewbox=${viewbox}`;
      await nominatimSlot();
      const res = await fetchJson<NominatimPlace[]>(url, { timeoutMs: 12000, retries: 1 });
      for (const p of res) found.set(`${p.osm_type}:${p.osm_id}`, p);
    } catch (e) {
      log(`OSM store search (${q}) failed: ${(e as Error).message}`);
    }
  }
  const db = await getDb();
  const out: Store[] = [];
  for (const [key, p] of found) {
    const name = p.name || p.display_name.split(",")[0];
    if (!name || SKIP_PLACE.test(name) || isNonGroceryMerchant(name)) continue;
    const lat = Number(p.lat), lng = Number(p.lon);
    if (haversineMiles(center.lat, center.lng, lat, lng) > radiusMiles + 0.5) continue;
    const chain = resolveChain(name);
    const a = p.address || {};
    const row = {
      chainSlug: chain.slug,
      chainName: chain.name,
      name: chain.patterns.length ? `${chain.name}${a.road ? ` – ${a.road}` : ""}` : name,
      address: [a.house_number, a.road].filter(Boolean).join(" ") || null,
      city: a.city || a.town || a.village || a.suburb || null,
      state: a.state || null,
      zip: a.postcode?.slice(0, 5) || null,
      lat, lng,
      locationPrecision: "exact" as const,
      source: "osm",
      externalId: key,
      loyaltyProgram: chain.loyaltyProgram,
      active: true,
      updatedAt: Date.now(),
    };
    const store = await upsertStore(db, row);
    out.push(store);
  }
  log(`OSM: ${out.length} grocery stores within ${radiusMiles} mi`);
  return out;
}

type StoreInsert = typeof schema.stores.$inferInsert;

export async function upsertStore(db: Awaited<ReturnType<typeof getDb>>, row: Omit<StoreInsert, "id"> & { id?: string }): Promise<Store> {
  if (row.externalId) {
    const [existing] = await db.select().from(schema.stores).where(and(eq(schema.stores.source, row.source), eq(schema.stores.externalId, row.externalId))).limit(1);
    if (existing) {
      const [updated] = await db.update(schema.stores).set({ ...row, id: undefined, updatedAt: Date.now() }).where(eq(schema.stores.id, existing.id)).returning();
      return updated;
    }
  }
  const [created] = await db.insert(schema.stores).values({ ...row, id: row.id ?? newId() }).returning();
  return created;
}

/**
 * Circular merchants that have no mapped physical location get a placeholder store at the ZIP
 * centroid (flagged `zip_centroid`) so their deals still participate in routing.
 */
export async function ensureChainStoreNear(center: GeoPoint, chain: ChainInfo, source: string, extra: Partial<StoreInsert> = {}): Promise<Store> {
  const db = await getDb();
  const nearby = await storesNear(center, 8);
  const match = nearby.find((s) => s.chainSlug === chain.slug);
  if (match) return match;
  return upsertStore(db, {
    chainSlug: chain.slug,
    chainName: chain.name,
    name: `${chain.name} (near ${center.zip})`,
    city: center.city, state: center.state, zip: center.zip,
    lat: center.lat, lng: center.lng,
    locationPrecision: "zip_centroid",
    source,
    externalId: `${chain.slug}:${center.zip}`,
    loyaltyProgram: chain.loyaltyProgram,
    active: true,
    updatedAt: Date.now(),
    ...extra,
  });
}

/**
 * Targeted lookup for a chain that publishes a circular here but was not in the generic sweep
 * (Nominatim caps results at 50, so big-box grocers in dense areas can be crowded out).
 */
export async function discoverChainStores(center: GeoPoint, chain: ChainInfo, radiusMiles: number, log: (m: string) => void = () => {}): Promise<Store[]> {
  if (!chain.patterns.length) return [];
  const box = boundingBox(center.lat, center.lng, radiusMiles);
  const viewbox = `${box.minLng},${box.maxLat},${box.maxLng},${box.minLat}`;
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(chain.name)}&format=jsonv2&addressdetails=1&bounded=1&limit=10&viewbox=${viewbox}`;
    await nominatimSlot();
    const res = await fetchJson<NominatimPlace[]>(url, { timeoutMs: 10000, retries: 0 });
    const db = await getDb();
    const out: Store[] = [];
    for (const p of res) {
      const name = p.name || p.display_name.split(",")[0];
      if (!chain.patterns.some((re) => re.test(name)) || SKIP_PLACE.test(name)) continue;
      const lat = Number(p.lat), lng = Number(p.lon);
      if (haversineMiles(center.lat, center.lng, lat, lng) > radiusMiles + 0.5) continue;
      const a = p.address || {};
      out.push(await upsertStore(db, {
        chainSlug: chain.slug, chainName: chain.name, name: `${chain.name}${a.road ? ` – ${a.road}` : ""}`,
        address: [a.house_number, a.road].filter(Boolean).join(" ") || null, city: a.city || a.town || a.village || a.suburb || null, state: a.state || null,
        zip: a.postcode?.slice(0, 5) || null, lat, lng, locationPrecision: "exact", source: "osm", externalId: `${p.osm_type}:${p.osm_id}`,
        loyaltyProgram: chain.loyaltyProgram, active: true, updatedAt: Date.now(),
      }));
    }
    if (out.length) log(`OSM: located ${out.length} ${chain.name} store(s)`);
    return out;
  } catch (e) {
    log(`OSM lookup for ${chain.name} failed: ${(e as Error).message}`);
    return [];
  }
}

export async function storesNear(center: { lat: number; lng: number }, radiusMiles: number): Promise<(Store & { distanceMiles: number })[]> {
  const db = await getDb();
  const box = boundingBox(center.lat, center.lng, radiusMiles);
  const rows = await db.select().from(schema.stores).where(and(
    eq(schema.stores.active, true),
    gte(schema.stores.lat, box.minLat), lte(schema.stores.lat, box.maxLat),
    gte(schema.stores.lng, box.minLng), lte(schema.stores.lng, box.maxLng),
  ));
  return rows
    // Sample stores (ValueMart, Fresh Fields...) only exist for demo ads, which the live site never shows.
    .filter((s) => s.source !== "demo" || env.demoDealsAllowed)
    .map((s) => ({ ...s, distanceMiles: haversineMiles(center.lat, center.lng, s.lat, s.lng) }))
    .filter((s) => s.distanceMiles <= radiusMiles)
    .sort((a, b) => a.distanceMiles - b.distanceMiles);
}
