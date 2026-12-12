import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fetchJson } from "@/lib/http";
import { isValidZip } from "@/lib/geo";
import { nominatimSlot } from "./stores";

export type GeoPoint = { zip: string; lat: number; lng: number; city: string | null; state: string | null; approximate: boolean };

type Zippopotam = { "post code": string; places: { "place name": string; longitude: string; latitude: string; "state abbreviation": string }[] };
type Nominatim = { lat: string; lon: string; display_name: string; address?: { city?: string; town?: string; village?: string; state?: string } }[];

const STATE_ABBR: Record<string, string> = { Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY", "District of Columbia": "DC" };

/**
 * Offline fallback: ZIP prefixes are allocated roughly geographically, so a 3-digit prefix table
 * gives a usable centroid when neither geocoder is reachable (dev boxes, outages).
 */
const PREFIX_CENTROIDS: [string, number, number, string][] = [
  ["010", 42.1, -72.6, "MA"], ["021", 42.36, -71.06, "MA"], ["030", 43.0, -71.5, "NH"], ["040", 43.7, -70.3, "ME"], ["050", 44.3, -72.6, "VT"], ["060", 41.8, -72.7, "CT"],
  ["070", 40.7, -74.2, "NJ"], ["080", 39.9, -75.0, "NJ"], ["100", 40.75, -73.98, "NY"], ["112", 40.65, -73.95, "NY"], ["120", 42.65, -73.75, "NY"], ["140", 42.9, -78.85, "NY"],
  ["150", 40.44, -79.99, "PA"], ["190", 39.95, -75.16, "PA"], ["197", 39.75, -75.55, "DE"], ["200", 38.9, -77.03, "DC"], ["210", 39.3, -76.6, "MD"], ["220", 38.8, -77.3, "VA"],
  ["230", 37.55, -77.45, "VA"], ["250", 38.35, -81.6, "WV"], ["270", 36.1, -79.8, "NC"], ["280", 35.22, -80.84, "NC"], ["290", 34.0, -81.03, "SC"], ["300", 33.75, -84.39, "GA"],
  ["320", 30.33, -81.65, "FL"], ["328", 28.54, -81.38, "FL"], ["331", 25.77, -80.19, "FL"], ["335", 27.95, -82.46, "FL"], ["350", 33.52, -86.8, "AL"], ["370", 36.16, -86.78, "TN"],
  ["380", 35.15, -90.05, "TN"], ["400", 38.25, -85.76, "KY"], ["430", 39.96, -83.0, "OH"], ["441", 41.5, -81.69, "OH"], ["452", 39.1, -84.51, "OH"], ["462", 39.77, -86.16, "IN"],
  ["480", 42.33, -83.05, "MI"], ["495", 42.96, -85.67, "MI"], ["500", 41.59, -93.62, "IA"], ["530", 43.04, -87.91, "WI"], ["537", 43.07, -89.4, "WI"], ["550", 44.98, -93.27, "MN"],
  ["570", 43.55, -96.7, "SD"], ["580", 46.88, -96.79, "ND"], ["590", 45.78, -108.5, "MT"], ["600", 42.05, -87.9, "IL"], ["606", 41.88, -87.63, "IL"], ["620", 38.63, -90.2, "IL"],
  ["630", 38.63, -90.2, "MO"], ["641", 39.1, -94.58, "MO"], ["660", 38.9, -94.7, "KS"], ["672", 37.69, -97.34, "KS"], ["680", 41.26, -95.94, "NE"], ["700", 29.95, -90.07, "LA"],
  ["720", 34.75, -92.29, "AR"], ["730", 35.47, -97.52, "OK"], ["750", 32.78, -96.8, "TX"], ["760", 32.75, -97.33, "TX"], ["770", 29.76, -95.37, "TX"], ["782", 29.42, -98.49, "TX"],
  ["787", 30.27, -97.74, "TX"], ["791", 35.22, -101.83, "TX"], ["799", 31.76, -106.49, "TX"], ["800", 39.74, -104.99, "CO"], ["809", 38.83, -104.82, "CO"], ["820", 41.14, -104.82, "WY"],
  ["832", 43.62, -116.2, "ID"], ["840", 40.76, -111.89, "UT"], ["850", 33.45, -112.07, "AZ"], ["857", 32.22, -110.97, "AZ"], ["870", 35.08, -106.65, "NM"], ["880", 32.3, -106.78, "NM"],
  ["891", 36.17, -115.14, "NV"], ["895", 39.53, -119.81, "NV"], ["900", 34.05, -118.24, "CA"], ["920", 32.72, -117.16, "CA"], ["926", 33.7, -117.8, "CA"], ["940", 37.77, -122.42, "CA"],
  ["945", 37.8, -122.27, "CA"], ["951", 37.34, -121.89, "CA"], ["958", 38.58, -121.49, "CA"], ["970", 45.52, -122.68, "OR"], ["980", 47.61, -122.33, "WA"], ["992", 47.66, -117.43, "WA"],
  ["995", 61.22, -149.9, "AK"], ["967", 21.31, -157.86, "HI"],
];

function prefixFallback(zip: string): GeoPoint {
  const n = Number(zip.slice(0, 3));
  let best = PREFIX_CENTROIDS[0];
  for (const row of PREFIX_CENTROIDS) if (Math.abs(Number(row[0]) - n) < Math.abs(Number(best[0]) - n)) best = row;
  // small deterministic jitter so neighbouring ZIPs don't collapse on one point
  const j = (Number(zip.slice(3)) % 100) / 100;
  return { zip, lat: best[1] + (j - 0.5) * 0.3, lng: best[2] + (j - 0.5) * 0.3, city: null, state: best[3], approximate: true };
}

export async function geocodeZip(zip: string): Promise<GeoPoint> {
  if (!isValidZip(zip)) throw new Error(`Invalid ZIP: ${zip}`);
  const db = await getDb();
  const [cached] = await db.select().from(schema.zipCache).where(eq(schema.zipCache.zip, zip)).limit(1);
  if (cached) return { zip, lat: cached.lat, lng: cached.lng, city: cached.city, state: cached.state, approximate: false };

  let point: GeoPoint | null = null;
  try {
    const z = await fetchJson<Zippopotam>(`https://api.zippopotam.us/us/${zip}`, { timeoutMs: 8000, retries: 1 });
    const p = z.places?.[0];
    if (p) point = { zip, lat: Number(p.latitude), lng: Number(p.longitude), city: p["place name"], state: p["state abbreviation"], approximate: false };
  } catch { /* fall through */ }
  if (!point) {
    try {
      await nominatimSlot();
      const n = await fetchJson<Nominatim>(`https://nominatim.openstreetmap.org/search?postalcode=${zip}&country=US&format=jsonv2&addressdetails=1&limit=1`, { timeoutMs: 8000 });
      const r = n?.[0];
      if (r) {
        const state = r.address?.state ? STATE_ABBR[r.address.state] ?? r.address.state : null;
        point = { zip, lat: Number(r.lat), lng: Number(r.lon), city: r.address?.city || r.address?.town || r.address?.village || null, state, approximate: false };
      }
    } catch { /* fall through */ }
  }
  if (!point) return prefixFallback(zip);
  await db.insert(schema.zipCache).values({ zip, lat: point.lat, lng: point.lng, city: point.city, state: point.state, fetchedAt: Date.now() }).onConflictDoNothing();
  return point;
}
