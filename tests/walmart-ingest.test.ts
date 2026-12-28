import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A throwaway SQLite file and Walmart credentials, set before any app module loads.
const dir = mkdtempSync(join(tmpdir(), "gg-walmart-"));
process.env.DATABASE_URL = `file:${join(dir, "t.db")}`;
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.WALMART_CONSUMER_ID = "consumer-test";
process.env.WALMART_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
process.env.WALMART_KEY_VERSION = "1";
process.env.WALMART_AFFILIATE_ID = "1234567";

const { and, eq } = await import("drizzle-orm");
const { getDb, schema } = await import("@/db");
const { fetchWalmart, saveWalmartStores, clearWalmartCache, WALMART_PRICE_TTL_MS } = await import("@/lib/ingest/walmart");
const { upsertCircular } = await import("@/lib/ingest/pipeline");
const { loadActiveDeals } = await import("@/lib/planner");
const { queryDeals } = await import("@/lib/services/deals");
const { walmartHandoff } = await import("@/lib/services/cart");

afterAll(() => {
  vi.unstubAllGlobals();
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows can hold the file briefly */ }
});

const center = { zip: "77063", lat: 29.7355, lng: -95.5117, city: "Houston", state: "TX", approximate: false };
const PRODUCTS: Record<string, unknown[]> = {
  eggs: [{ itemId: 145051970, name: "Great Value Large White Eggs, 12 Count", salePrice: 2.97, msrp: 5.99, categoryPath: "Food/Dairy & Eggs/Eggs", stock: "Available", offerType: "ONLINE_AND_STORE" }],
  rice: [{ itemId: 10315162, name: "Great Value Long Grain Enriched Rice, 32 oz", salePrice: 1.5, rollBack: true, categoryPath: "Food/Pantry/Rice", stock: "Available", offerType: "ONLINE_AND_STORE" }],
  milk: [{ itemId: 10450114, name: "Great Value Whole Vitamin D Milk, Gallon, 128 fl oz", salePrice: 3.12, categoryPath: "Food/Dairy & Eggs/Milk", stock: "Available", offerType: "ONLINE_AND_STORE" }],
  bananas: [{ itemId: 44390948, name: "Fresh Banana Fruit, Each", salePrice: 0.27, categoryPath: "Food/Fresh Produce/Fruits", stock: "Available", offerType: "ONLINE_AND_STORE" }],
  pasta: [{ itemId: 999, name: "Pasta Maker Machine, 9 Settings", salePrice: 39.99, categoryPath: "Home/Kitchen", stock: "Available", offerType: "ONLINE_AND_STORE" }],
};
let storesBody: unknown = [];
const calls: { url: URL; headers: Record<string, string> }[] = [];

function mockWalmart() {
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    if (url.pathname.endsWith("/stores")) return new Response(JSON.stringify(storesBody), { status: 200 });
    if (url.pathname.endsWith("/search")) {
      const q = (url.searchParams.get("query") || "").toLowerCase();
      const key = Object.keys(PRODUCTS).find((k) => q.includes(k));
      return new Response(JSON.stringify({ query: q, items: key ? PRODUCTS[key] : [] }), { status: 200 });
    }
    return new Response("not found", { status: 404 });
  }));
}

describe("Walmart ingestion", () => {
  const now = Date.now();
  let pull: Awaited<ReturnType<typeof fetchWalmart>>;

  beforeAll(async () => {
    mockWalmart();
    storesBody = [
      { no: 1234, name: "WM Supercenter", coordinates: [-95.5118, 29.7356], streetAddress: "1 Main St", city: "Houston", stateProvCode: "TX", zip: "77063", country: "US" },
      { no: 99, name: "WM Supercenter", coordinates: [-96.8, 32.8], country: "US" },
    ];
    clearWalmartCache();
    pull = await fetchWalmart(center, 5, () => {}, now);
    await saveWalmartStores(pull.stores);
    for (const c of pull.circulars) await upsertCircular(c, center);
  });

  it("signs every request and passes our publisher ID and the Food category", () => {
    expect(calls.length).toBeGreaterThan(10);
    for (const c of calls) {
      const h = c.headers;
      const v = createVerify("RSA-SHA256");
      v.update(`consumer-test\n${h["WM_CONSUMER.INTIMESTAMP"]}\n1\n`);
      expect(v.verify(publicKey, h["WM_SEC.AUTH_SIGNATURE"], "base64")).toBe(true);
    }
    const search = calls.find((c) => c.url.pathname.endsWith("/search"))!;
    expect(search.url.searchParams.get("publisherId")).toBe("1234567");
    expect(search.url.searchParams.get("categoryId")).toBe("976759");
    expect(calls.find((c) => c.url.pathname.endsWith("/stores"))!.url.searchParams.get("zip")).toBe("77063");
  });

  it("saves only the nearby store, at its exact location", async () => {
    expect(pull.stores.map((s) => s.no)).toEqual([1234]);
    const db = await getDb();
    const rows = await db.select().from(schema.stores).where(eq(schema.stores.source, "walmart"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ chainSlug: "walmart", name: "Walmart Supercenter – 1 Main St", locationPrecision: "exact", externalId: "walmart:1234" });
  });

  it("stores everyday prices and rollbacks that expire 24 hours after the pull, skipping guessed sizes and non-food", async () => {
    expect(pull.circulars).toHaveLength(1);
    expect(pull.circulars[0].validTo).toBe(now + WALMART_PRICE_TTL_MS);
    const db = await getDb();
    const rows = await db.select().from(schema.deals).where(eq(schema.deals.source, "walmart"));
    const byId = new Map(rows.map((r) => [r.externalId, r]));
    expect([...byId.keys()].sort()).toEqual(["10315162", "10450114", "145051970"]); // no "each" banana, no pasta maker
    expect(byId.get("145051970")).toMatchObject({ canonicalId: "eggs", everyday: true, dealScore: 0, originalPriceCents: null, validTo: now + WALMART_PRICE_TTL_MS });
    expect(byId.get("10450114")).toMatchObject({ canonicalId: "milk", everyday: true, packageQty: 128 });
    expect(byId.get("10315162")).toMatchObject({ canonicalId: "rice", everyday: false, saleStory: "Rollback" });
    expect(byId.get("10315162")!.dealScore).toBeGreaterThan(0);
  });

  it("never records Walmart prices in our price history (no price tracking on Walmart products)", async () => {
    const db = await getDb();
    expect(await db.select().from(schema.priceObservations).where(eq(schema.priceObservations.source, "walmart"))).toHaveLength(0);
  });

  it("plans see every Walmart price until it is 24 hours old, then none", async () => {
    const live = await loadActiveDeals(center.zip, ["walmart"]);
    expect(live.map((d) => d.canonicalId).sort()).toEqual(["eggs", "milk", "rice"]);
    expect(live.find((d) => d.canonicalId === "eggs")!.everyday).toBe(true);
    const db = await getDb();
    const eggs = live.find((d) => d.canonicalId === "eggs")!;
    await db.update(schema.deals).set({ validTo: Date.now() - 1000 }).where(eq(schema.deals.id, eggs.id));
    expect((await loadActiveDeals(center.zip, ["walmart"])).map((d) => d.canonicalId).sort()).toEqual(["milk", "rice"]);
    await db.update(schema.deals).set({ validTo: now + WALMART_PRICE_TTL_MS }).where(eq(schema.deals.id, eggs.id));
  });

  it("the deals page shows the rollback but not everyday prices", async () => {
    const ctx = { zip: center.zip, center, stores: [], chainSlugs: ["walmart"], live: true } as unknown as Parameters<typeof queryDeals>[0];
    const { deals } = await queryDeals(ctx);
    expect(deals.map((d) => d.externalId)).toEqual(["10315162"]);
  });

  it("reuses the same product prices for the next ZIP instead of searching again", async () => {
    const before = calls.filter((c) => c.url.pathname.endsWith("/search")).length;
    const again = await fetchWalmart({ ...center, zip: "77057" }, 5, () => {}, now + 60_000);
    expect(again.circulars[0].items.length).toBe(pull.circulars[0].items.length);
    expect(calls.filter((c) => c.url.pathname.endsWith("/search")).length).toBe(before);
  });

  it("gives nothing where no Walmart is within the radius", async () => {
    storesBody = [{ no: 99, name: "WM Supercenter", coordinates: [-96.8, 32.8], country: "US" }];
    const none = await fetchWalmart(center, 5, () => {}, now);
    expect(none).toEqual({ circulars: [], stores: [] });
    storesBody = [];
  });

  it("the Walmart handoff puts Walmart-priced lines straight into the cart, through our affiliate link", async () => {
    const db = await getDb();
    await db.insert(schema.users).values({ id: "u1", email: "w@example.com", passwordHash: "x", name: "W" });
    await db.insert(schema.households).values({ id: "h1", name: "H", inviteCode: "INVW", ownerId: "u1" });
    await db.insert(schema.shoppingLists).values({ id: "l1", householdId: "h1", name: "This week", createdBy: "u1" });
    const [eggs] = await db.select().from(schema.deals).where(and(eq(schema.deals.source, "walmart"), eq(schema.deals.externalId, "145051970")));
    const [rice] = await db.select().from(schema.deals).where(and(eq(schema.deals.source, "walmart"), eq(schema.deals.externalId, "10315162")));
    await db.insert(schema.shoppingListItems).values([
      { id: "i1", listId: "l1", label: "Large eggs", storeName: "Walmart Supercenter – 1 Main St", qty: 2, dealId: eggs.id, estPriceCents: 594 },
      { id: "i2", listId: "l1", label: "Rice", storeName: "Walmart Supercenter – 1 Main St", qty: 1, dealId: rice.id, estPriceCents: 150 },
      { id: "i3", listId: "l1", label: "Saffron", storeName: "Any store", qty: 1, estPriceCents: 999 },
    ]);
    const h = await walmartHandoff("u1", "h1", "l1");
    expect(h.attributed).toBe(true);
    const u = new URL(h.url);
    expect(u.hostname).toBe("goto.walmart.com");
    expect(u.searchParams.get("u")).toBe("https://affil.walmart.com/cart/addToCart?items=145051970|2,10315162|1");
    expect(h.note).toMatch(/Adds 2 items to your Walmart cart\. Search Walmart for the other 1/);
  });
});
