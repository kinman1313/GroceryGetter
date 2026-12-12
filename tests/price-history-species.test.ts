import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "gg-species-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

const { getDb, schema } = await import("@/db");
const { loadHistory } = await import("@/lib/prices/store");

describe("price history never learns from a price filed under the wrong animal", () => {
  it("leaves pork steak prices recorded as beef out of beef's history, without deleting them", async () => {
    const db = await getDb();
    const row = (id: string, rawName: string, weekKey: string, micros: number) => ({
      id, source: "flipp", externalId: id, zip: "75013", region: "750", weekKey, chainSlug: "kroger", chainName: "Kroger", rawName, canonicalId: "beef_steak",
      matchConfidence: 0.75, dealType: "per_lb", priceCents: 199, packageQty: 16, packageUnit: "oz", pricePerUnitMicros: micros, validFrom: 1, validTo: 2, firstSeenAt: 1, lastSeenAt: 2,
    });
    await db.insert(schema.priceObservations).values([
      row("a", "SEASONED PORK STEAKS", "2026-11-18", 124000),
      row("b", "USDA Choice Beef New York Strip Steaks", "2026-11-18", 899000),
      row("c", "Boneless Ribeye Steak", "2026-11-25", 999000),
    ]);
    const history = await loadHistory("kroger", "75013", ["beef_steak"], "2026-12-02");
    expect((history.get("beef_steak") ?? []).map((o) => o.pricePerUnitMicros).sort()).toEqual([899000, 999000]);
    // History is permanent: the row is still stored.
    expect((await db.select().from(schema.priceObservations)).length).toBe(3);
  });
});
