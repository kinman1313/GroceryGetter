import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "gg-delete-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

const { getDb, schema } = await import("@/db");
const { signup, deleteAccount } = await import("@/lib/services/users");
const { deleteReceipt } = await import("@/lib/services/receipts");
const { eq, and, like } = await import("drizzle-orm");

let n = 0;
const PW = "correct horse battery 9";
const mkUser = async (inviteCode?: string) => signup({ email: `del${++n}@example.com`, password: PW, name: "Del Tester", zip: "60614", inviteCode });

async function addReceiptAndTrip(householdId: string, userId: string) {
  const db = await getDb();
  const id = `rc${++n}`;
  const tripId = `tr${n}`;
  await db.insert(schema.trips).values({ id: tripId, householdId, listId: `l${n}`, completedBy: userId, totalCents: 5000, retailCents: 6000, savingsCents: 1000, itemCount: 5, shareSlug: `slug${n}`, shareEnabled: true, receiptId: id });
  await db.insert(schema.receipts).values({ id, householdId, userId, tripId, status: "applied", method: "ocr", items: [] });
  return { receiptId: id, tripId };
}

const count = async (table: "receipts" | "trips" | "households" | "users", col: string, val: string) => {
  const db = await getDb();
  const t = schema[table] as never;
  const c = (t as Record<string, never>)[col];
  return (await db.select().from(t).where(eq(c, val))).length;
};

describe("account deletion, by household case", () => {
  it("last member: the household, its scans and its share pages all go", async () => {
    const u = await mkUser();
    const { receiptId, tripId } = await addReceiptAndTrip(u.householdId!, u.id);
    await deleteAccount(u.id);
    expect(await count("users", "id", u.id)).toBe(0);
    expect(await count("households", "id", u.householdId!)).toBe(0);
    expect(await count("receipts", "id", receiptId)).toBe(0);
    expect(await count("trips", "id", tripId)).toBe(0);
  });

  it("others remain: the member leaves, ownership moves, household scans and share pages stay", async () => {
    const owner = await mkUser();
    const db = await getDb();
    const [h] = await db.select().from(schema.households).where(eq(schema.households.id, owner.householdId!));
    const member = await mkUser(h.inviteCode);
    expect(member.householdId).toBe(owner.householdId);
    const { receiptId, tripId } = await addReceiptAndTrip(owner.householdId!, owner.id);

    await deleteAccount(owner.id);

    expect(await count("users", "id", owner.id)).toBe(0);
    expect(await count("households", "id", owner.householdId!)).toBe(1);
    const [after] = await db.select().from(schema.households).where(eq(schema.households.id, owner.householdId!));
    expect(after.ownerId).toBe(member.id);
    const members = await db.select().from(schema.householdMembers).where(eq(schema.householdMembers.householdId, owner.householdId!));
    expect(members.map((m) => m.userId)).toEqual([member.id]);
    expect(members[0].role).toBe("owner");
    // The scan and the share page belong to the household, so the remaining member keeps them.
    expect(await count("receipts", "id", receiptId)).toBe(1);
    expect(await count("trips", "id", tripId)).toBe(1);
  });

  it("a non-owner member leaving changes nothing for the household", async () => {
    const owner = await mkUser();
    const db = await getDb();
    const [h] = await db.select().from(schema.households).where(eq(schema.households.id, owner.householdId!));
    const member = await mkUser(h.inviteCode);
    const { receiptId } = await addReceiptAndTrip(owner.householdId!, owner.id);
    await deleteAccount(member.id);
    const [after] = await db.select().from(schema.households).where(eq(schema.households.id, owner.householdId!));
    expect(after.ownerId).toBe(owner.id);
    expect(await count("receipts", "id", receiptId)).toBe(1);
  });

  it("deleting a scan removes the prices it added but never ad prices", async () => {
    const u = await mkUser();
    const db = await getDb();
    const { receiptId } = await addReceiptAndTrip(u.householdId!, u.id);
    const base = { zip: "60614", region: "606", weekKey: "2026-12-06", chainSlug: "jewel", chainName: "Jewel-Osco", rawName: "Milk", canonicalId: null, dealType: "sale", priceCents: 299, validFrom: 1, validTo: 2, firstSeenAt: 1, lastSeenAt: 1 };
    await db.insert(schema.priceObservations).values([
      { ...base, id: "po1", source: "receipt", externalId: `${receiptId}:0` },
      { ...base, id: "po2", source: "flipp", externalId: "ad-1" },
    ]);
    await deleteReceipt(u.householdId!, receiptId);
    const left = await db.select().from(schema.priceObservations);
    expect(left.map((r) => r.id)).toEqual(["po2"]);
    expect(await db.select().from(schema.priceObservations).where(and(eq(schema.priceObservations.source, "receipt"), like(schema.priceObservations.externalId, `${receiptId}:%`)))).toHaveLength(0);
    // the trip keeps its totals but no longer claims a receipt
    const [trip] = await db.select().from(schema.trips).where(eq(schema.trips.householdId, u.householdId!));
    expect(trip.receiptId).toBeNull();
    expect(trip.totalCents).toBe(5000);
  });
});
