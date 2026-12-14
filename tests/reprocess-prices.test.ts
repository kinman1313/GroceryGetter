import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "gg-reprocess-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

const { getDb, schema } = await import("@/db");
const { reprocessObservations, reprocessObservation } = await import("@/lib/prices/reprocess");
const { eq } = await import("drizzle-orm");
const { CATALOG_BY_ID } = await import("@/data/catalog");

const base = { source: "flipp", zip: "60614", region: "606", weekKey: "2026-11-25", chainSlug: "jewel", chainName: "Jewel-Osco", matchConfidence: 0.9, dealType: "regular", originalPriceCents: null, qtyRequired: 1, regularPerUnitMicros: null, loyaltyRequired: false, rejected: false, validFrom: 1, validTo: 2, firstSeenAt: 1, lastSeenAt: 1, rawPriceText: "$9.99" };
const rows = [
  // patties priced as if 8 × 32 oz: the count was multiplied by the total weight
  { ...base, id: "p1", externalId: "a", rawName: "Jack's Hamburger Patties 8 ct 2 lb", canonicalId: "frozen_burgers", priceCents: 999, packageQty: 256, packageUnit: "oz", pricePerUnitMicros: 39_023 },
  // cod filed as cheddar
  { ...base, id: "p2", externalId: "b", rawName: "Red Lobster Cheddar Bay Biscuit Cod, 11.6 ounces", canonicalId: "cheddar", priceCents: 899, packageQty: 11.6, packageUnit: "oz", pricePerUnitMicros: 77_500 },
  // size unreadable ("onz" before the fix) so the typical rice package was assumed
  { ...base, id: "p3", externalId: "c", rawName: "Mahatma Long Grain White Rice 5 onz", canonicalId: "rice", priceCents: 199, packageQty: CATALOG_BY_ID["rice"].typicalPackageQty, packageUnit: "oz", pricePerUnitMicros: 2_000 },
  // a healthy row that must not change
  { ...base, id: "p4", externalId: "d", rawName: "Great Value Long Grain Rice 5 lb", canonicalId: "rice", priceCents: 450, packageQty: 80, packageUnit: "oz", pricePerUnitMicros: 56_250 },
];

describe("reprocessing stored prices", () => {
  it("fixes rows hit by the defects, leaves healthy rows, and never deletes or rewrites raw fields", async () => {
    const db = await getDb();
    await db.insert(schema.priceObservations).values(rows);
    const before = await db.select().from(schema.priceObservations);

    const dry = await reprocessObservations({ apply: false });
    expect(dry.scanned).toBe(4);
    expect(dry.changed).toBe(3);
    expect(await db.select().from(schema.priceObservations)).toEqual(before); // a dry run changes nothing

    const done = await reprocessObservations({ apply: true });
    expect(done.changed).toBe(3);
    const after = await db.select().from(schema.priceObservations);
    expect(after).toHaveLength(4); // nothing deleted
    const get = (id: string) => after.find((r) => r.id === id)!;

    expect(get("p1")).toMatchObject({ canonicalId: "frozen_burgers", packageQty: 32, packageUnit: "oz", pricePerUnitMicros: Math.round((9.99 / 32) * 1e6) });
    expect(get("p2").canonicalId).toBe("cod");
    expect(get("p3")).toMatchObject({ packageQty: 5, packageUnit: "oz" });
    expect(get("p4")).toEqual(before.find((r) => r.id === "p4")); // untouched

    // Raw record is preserved exactly.
    for (const r of after) {
      const o = before.find((x) => x.id === r.id)!;
      expect({ rawName: r.rawName, rawPriceText: r.rawPriceText, priceCents: r.priceCents, weekKey: r.weekKey, zip: r.zip, validFrom: r.validFrom }).toEqual({ rawName: o.rawName, rawPriceText: o.rawPriceText, priceCents: o.priceCents, weekKey: o.weekKey, zip: o.zip, validFrom: o.validFrom });
    }
  });

  it("is idempotent: a second pass changes nothing", async () => {
    const again = await reprocessObservations({ apply: true });
    expect(again.changed).toBe(0);
  });

  it("an unreadable size with an assumed typical package is cleared, never invented", async () => {
    const db = await getDb();
    await db.insert(schema.priceObservations).values({ ...base, id: "p5", externalId: "e", weekKey: "2026-12-02", rawName: "Mahatma Long Grain White Rice 32 xyzz", canonicalId: "rice", priceCents: 299, packageQty: CATALOG_BY_ID["rice"].typicalPackageQty, packageUnit: "oz", pricePerUnitMicros: 3_000 });
    const [row] = await db.select().from(schema.priceObservations).where(eq(schema.priceObservations.id, "p5"));
    const r = reprocessObservation(row)!;
    expect(r.patch).toMatchObject({ packageQty: null, pricePerUnitMicros: null });
  });
});
