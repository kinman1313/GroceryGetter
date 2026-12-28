import { describe, expect, it } from "vitest";
import { createPublicKey, createVerify, generateKeyPairSync } from "node:crypto";
import { parseWalmartPrivateKey, walmartAuthHeaders, walmartItemToRaw, walmartStoreName, walmartStoresWithin, WALMART_SEARCH_TERMS } from "@/lib/ingest/walmart";
import { walmartCartUrl } from "@/lib/services/cart";
import { normalizeDeal } from "@/lib/normalize";
import { bestDealsByChain, buildPriceIndex, offerIsDeal, regularUnitPrice } from "@/lib/planner/pricing";
import { buildShoppingList, listTotals } from "@/lib/planner/list";
import { solvePlan } from "@/lib/planner/solver";
import type { PlanConstraints } from "@/db/schema";
import type { PlanDeal, PlanStore } from "@/lib/planner/types";
import { staticCatalog, staticRecipes } from "./helpers";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pkcs8Pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const pkcs1Pem = privateKey.export({ type: "pkcs1", format: "pem" }).toString();
const pkcs8Der = privateKey.export({ type: "pkcs8", format: "der" });

const verify = (headers: Record<string, string>, key = publicKey) => {
  const v = createVerify("RSA-SHA256");
  v.update(`${headers["WM_CONSUMER.ID"]}\n${headers["WM_CONSUMER.INTIMESTAMP"]}\n${headers["WM_SEC.KEY_VERSION"]}\n`);
  return v.verify(key, headers["WM_SEC.AUTH_SIGNATURE"], "base64");
};

describe("Walmart request signing", () => {
  it("signs consumer id, millisecond timestamp and key version, each newline-terminated, with RSA-SHA256", () => {
    const h = walmartAuthHeaders({ consumerId: "abc-123", keyVersion: "2", key: parseWalmartPrivateKey(pkcs8Pem) }, 1767225600123);
    expect(h["WM_CONSUMER.ID"]).toBe("abc-123");
    expect(h["WM_CONSUMER.INTIMESTAMP"]).toBe("1767225600123");
    expect(h["WM_SEC.KEY_VERSION"]).toBe("2");
    expect(verify(h)).toBe(true);
    // A signature over the string without the trailing newline (a common mistake) would not verify.
    const wrong = createVerify("RSA-SHA256");
    wrong.update(`abc-123\n1767225600123\n2`);
    expect(wrong.verify(publicKey, h["WM_SEC.AUTH_SIGNATURE"], "base64")).toBe(false);
  });

  it("reads the private key however it was pasted into the environment", () => {
    const forms = [
      pkcs8Pem,
      pkcs1Pem,
      pkcs8Pem.replace(/\n/g, "\\n"), // one-line env var with literal \n
      Buffer.from(pkcs8Pem).toString("base64"),
      pkcs8Der.toString("base64"), // what walmart.io's key instructions produce
    ];
    for (const raw of forms) {
      const h = walmartAuthHeaders({ consumerId: "c", keyVersion: "1", key: parseWalmartPrivateKey(raw) });
      expect(verify(h, createPublicKey(publicKey.export({ type: "spki", format: "pem" })))).toBe(true);
    }
    expect(() => parseWalmartPrivateKey("   ")).toThrow();
  });
});

describe("Walmart search results", () => {
  const item = (over: Record<string, unknown> = {}) => ({ itemId: 10450114, name: "Great Value Large White Eggs, 12 Count", salePrice: 2.97, msrp: 4.99, categoryPath: "Food/Dairy & Eggs/Eggs", stock: "Available", offerType: "ONLINE_AND_STORE", ...over });

  it("turns an in-store grocery into an everyday price, never using MSRP as a regular price", () => {
    const raw = walmartItemToRaw(item())!;
    expect(raw).toMatchObject({ externalId: "10450114", currentPrice: 2.97, originalPrice: null, saleStory: "Everyday price", everyday: true });
    const n = normalizeDeal(raw);
    expect(n.canonicalId).toBe("eggs");
    expect(n.packageQty).toBe(12);
    expect(n.originalPriceCents).toBeNull();
  });

  it("marks rollbacks and clearance as sales, with Walmart's own was-price when given", () => {
    expect(walmartItemToRaw(item({ rollBack: true }))).toMatchObject({ saleStory: "Rollback", everyday: false, originalPrice: null });
    expect(walmartItemToRaw(item({ clearance: true }))).toMatchObject({ saleStory: "Clearance", everyday: false });
    expect(walmartItemToRaw(item({ rollBack: true, wasPrice: "3.48" }))).toMatchObject({ originalPrice: 3.48 });
    // A "was" price at or below today's price is not a regular price.
    expect(walmartItemToRaw(item({ rollBack: true, wasPrice: 2.5 }))).toMatchObject({ originalPrice: null });
  });

  it("skips what a shopper can't buy on a Walmart shelf", () => {
    expect(walmartItemToRaw(item({ offerType: "ONLINE_ONLY" }))).toBeNull();
    expect(walmartItemToRaw(item({ marketplace: true }))).toBeNull();
    expect(walmartItemToRaw(item({ sellerInfo: "SomeSeller LLC" }))).toBeNull();
    expect(walmartItemToRaw(item({ stock: "Not available" }))).toBeNull();
    expect(walmartItemToRaw(item({ categoryPath: "Household Essentials/Paper Towels" }))).toBeNull();
    expect(walmartItemToRaw(item({ salePrice: 0 }))).toBeNull();
    expect(walmartItemToRaw(item({ salePrice: undefined }))).toBeNull();
    expect(walmartItemToRaw(item({ sellerInfo: "Walmart.com" }))).not.toBeNull();
    expect(walmartItemToRaw(item({ stock: "Limited Supply" }))).not.toBeNull();
  });

  it("adds the size field only when the name has none, and reads Walmart's milk names as milk", () => {
    expect(walmartItemToRaw(item({ name: "Great Value Long Grain Rice", size: "32 oz" }))!.name).toBe("Great Value Long Grain Rice, 32 oz");
    expect(walmartItemToRaw(item({ name: "Great Value Rice, 32 oz", size: "2 lb" }))!.name).toBe("Great Value Rice, 32 oz");
    const milk = normalizeDeal(walmartItemToRaw(item({ name: "Great Value Whole Vitamin D Milk, Gallon, 128 fl oz", salePrice: 3.12 }))!);
    expect(milk.canonicalId).toBe("milk");
    expect(milk.packageQty).toBe(128);
  });

  it("searches once per catalog product", () => {
    expect(WALMART_SEARCH_TERMS.length).toBeGreaterThan(50);
    expect(new Set(WALMART_SEARCH_TERMS.map((t) => t.id)).size).toBe(WALMART_SEARCH_TERMS.length);
  });
});

describe("Walmart store locator", () => {
  const center = { lat: 29.7355, lng: -95.5117 };
  it("keeps grocery stores inside the radius, nearest first, reading [lon, lat] coordinates", () => {
    const stores = walmartStoresWithin([
      { no: 2, name: "Neighborhood Market", coordinates: [-95.52, 29.74], streetAddress: "2 Main", city: "Houston", stateProvCode: "TX", zip: "77063-1234", country: "US" },
      { no: 1, name: "WM Supercenter", coordinates: [-95.5118, 29.7356], streetAddress: "1 Main", country: "US" },
      { no: 3, name: "WM Supercenter", coordinates: [-96.8, 32.8], country: "US" }, // Dallas: far outside
      { no: 4, name: "Walmart Pharmacy", coordinates: [-95.512, 29.736] },
      { no: 5, name: "WM Supercenter", coordinates: [-95.51, 29.73], country: "CA" },
    ], center, 5);
    expect(stores.map((s) => s.no)).toEqual([1, 2]);
    expect(stores[0]).toMatchObject({ name: "Walmart Supercenter", lat: 29.7356, lng: -95.5118 });
    expect(stores[1]).toMatchObject({ name: "Walmart Neighborhood Market", zip: "77063" });
    expect(walmartStoreName(undefined)).toBe("Walmart");
  });
});

describe("Walmart add-to-cart link", () => {
  it("lists each item once with whole-package quantities", () => {
    expect(walmartCartUrl([{ itemId: "111", qty: 2 }, { itemId: "222", qty: 1.6 }, { itemId: "111", qty: 5 }, { itemId: "333", qty: 2.5, unitLabel: "lb" }, { itemId: "abc", qty: 1 }]))
      .toBe("https://affil.walmart.com/cart/addToCart?items=111|2,222|2,333|1");
    expect(walmartCartUrl([])).toBeNull();
  });
});

/* ---------------------------- planning with Walmart prices ---------------------------- */

const catalog = staticCatalog();
const recipes = staticRecipes();
const walmartStore: PlanStore = { id: "store-walmart", chainSlug: "walmart", chainName: "Walmart", name: "Walmart Supercenter – 1 Main", distanceMiles: 1.2, loyaltyProgram: null, locationPrecision: "exact", source: "walmart" };
const otherStore: PlanStore = { id: "store-aldi", chainSlug: "aldi", chainName: "ALDI", name: "ALDI", distanceMiles: 0.8, loyaltyProgram: null, locationPrecision: "exact", source: "osm" };

/** A Walmart price for a catalog product at `ratio` × our typical unit price. */
function walmartDeal(id: string, ratio: number, over: Partial<PlanDeal> = {}): PlanDeal {
  const item = catalog[id];
  const micros = Math.round(item.baselinePricePerUnitMicros * ratio);
  return {
    id: `wm-${id}`, source: "walmart", chainSlug: "walmart", chainName: "Walmart", canonicalId: id, rawName: item.name.split("(")[0].trim(), dealType: "regular",
    priceCents: Math.round((micros * item.typicalPackageQty) / 10000), packageQty: item.typicalPackageQty, packageUnit: item.baseUnit, pricePerUnitMicros: micros,
    discountPct: Math.round((1 - ratio) * 10000) / 10000, qtyRequired: 1, conditions: { loyaltyRequired: false, digitalCouponRequired: false, limit: null, minQty: null, memberOnly: false, notes: [] },
    matchConfidence: 0.9, imageUrl: null, status: "active", originalPriceCents: null, historyRegularCents: null, everyday: true, ...over,
  };
}

describe("pricing with Walmart's posted prices", () => {
  it("an everyday price is the regular price: no savings and never a deal, even well below typical", () => {
    const cheap = walmartDeal("rice", 0.6);
    expect(offerIsDeal(cheap)).toBe(false);
    expect(regularUnitPrice(catalog.rice, cheap)).toEqual({ micros: cheap.pricePerUnitMicros, basis: "store" });
    const rollback = walmartDeal("rice", 0.6, { everyday: false, dealType: "regular" });
    expect(offerIsDeal(rollback)).toBe(true);
    expect(regularUnitPrice(catalog.rice, rollback).basis).toBe("typical");
  });

  it("a Walmart-only trip pays Walmart's price even above typical; a mixed trip keeps typical where the other store's price is unknown", () => {
    const pricey = walmartDeal("eggs", 1.25);
    const byChain = bestDealsByChain([pricey]);
    expect(byChain.get("walmart")?.get("eggs")).toBe(pricey); // kept although not cheaper than typical

    const only = buildPriceIndex(catalog, [walmartStore], byChain, []);
    expect(only.eggs.deal).toBe(pricey);
    expect(only.eggs.pricePerUnitMicros).toBe(pricey.pricePerUnitMicros);
    expect(only.eggs.isDeal).toBe(false);
    // A product Walmart's feed did not price stays at the typical estimate.
    expect(only.milk.deal).toBeNull();

    const mixed = buildPriceIndex(catalog, [walmartStore, otherStore], byChain, []);
    expect(mixed.eggs.deal).toBeNull();
    expect(mixed.eggs.pricePerUnitMicros).toBe(catalog.eggs.baselinePricePerUnitMicros);

    // Cheaper than typical: chosen on a mixed trip too.
    const cheap = walmartDeal("eggs", 0.8);
    expect(buildPriceIndex(catalog, [walmartStore, otherStore], bestDealsByChain([cheap]), []).eggs.deal).toBe(cheap);
  });

  it("other sources' ads above typical are still never routed to", () => {
    const flippAbove = { ...walmartDeal("eggs", 1.25), source: "flipp", chainSlug: "aldi", chainName: "ALDI", everyday: false };
    expect(bestDealsByChain([flippAbove]).get("aldi")).toBeUndefined();
  });

  it("plans and lists for a Walmart-only shopper are priced from Walmart with no invented savings", () => {
    const deals = Object.keys(catalog).map((id, i) => walmartDeal(id, i % 2 ? 1.15 : 0.9));
    const constraints: PlanConstraints = { days: 7, mealsPerDay: 3, householdSize: 2, budgetCents: 15000, dietTags: [], allergens: [], dislikes: [], macroTargets: { calories: 2000, proteinG: 110, carbsG: 220, fatG: 70 }, maxStores: 1, maxPrepMinutes: 45, radiusMiles: 5, zip: "77063" };
    const result = solvePlan({ constraints, catalog, recipes, deals, stores: [walmartStore], pantry: {}, sponsorships: [], seed: 3 });
    expect(result.slots.length).toBeGreaterThan(0);
    const bought = result.list.filter((l) => !l.fromPantry);
    expect(bought.length).toBeGreaterThan(5);
    for (const l of bought) {
      expect(l.storeName).toBe(walmartStore.name);
      expect(l.dealId).toMatch(/^wm-/);
      expect(l.retailPriceCents).toBe(l.estPriceCents);
      expect(l.retailBasis).toBe("store");
      expect(l.detail).toContain("Walmart.com everyday price");
      expect(l.detail).not.toMatch(/% off/);
    }
    expect(result.savingsCents).toBe(0);
    expect(result.dealCoveragePct).toBe(0);

    // Same plan priced at typical prices (no Walmart data) costs differently: the list really uses Walmart's prices.
    const prices = buildPriceIndex(catalog, [walmartStore], new Map(), []);
    const typical = listTotals(buildShoppingList(result.slots, catalog, prices, {}, [walmartStore]));
    expect(typical.totalCents).not.toBe(listTotals(result.list).totalCents);
  });

  it("a Walmart rollback well below typical counts as a deal and says it is a Walmart.com price", () => {
    const rb = walmartDeal("rice", 0.6, { everyday: false });
    const prices = buildPriceIndex(catalog, [walmartStore], bestDealsByChain([rb]), []);
    expect(prices.rice.isDeal).toBe(true);
    const slot = { dayIndex: 0, mealType: "dinner", recipe: { ...recipes[0], servings: 1, ingredients: [{ canonicalId: "rice", qty: 8, optional: false, note: null }] }, servings: 1, costCents: 0, retailCents: 0, dealCoveragePct: 0, macrosPerServing: { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }, why: "" };
    const [line] = buildShoppingList([slot], catalog, prices, {}, [walmartStore]);
    expect(line.detail).toContain("40% off");
    expect(line.detail).toContain("Walmart.com price");
    expect(line.retailPriceCents).toBeGreaterThan(line.estPriceCents);
  });
});

describe("Walmart price disclosure", () => {
  it("is shown only for lines priced from Walmart", async () => {
    const { detailHasWalmartPrice } = await import("@/lib/walmart-copy");
    expect(detailHasWalmartPrice("2 × 12 ct @ $2.97 · 24.8¢/ct · Walmart.com everyday price")).toBe(true);
    expect(detailHasWalmartPrice("1 × 32 oz @ $1.50 · 40% off · vs ~$2.88 typical · Walmart.com price")).toBe(true);
    expect(detailHasWalmartPrice("1 × 32 oz @ $1.50 · regular price (est.)")).toBe(false);
    expect(detailHasWalmartPrice(null)).toBe(false);
  });
});
