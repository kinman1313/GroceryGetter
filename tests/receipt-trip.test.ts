import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A throwaway SQLite file, set before any DB module loads.
const dir = mkdtempSync(join(tmpdir(), "gg-receipt-"));
process.env.DATABASE_URL = `file:${join(dir, "t.db")}`;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const today = new Date();
const stamp = `${today.getUTCMonth() + 1}/${today.getUTCDate()}/${today.getUTCFullYear()}`;
const RECEIPT = `KROGER
DALLAS, TX 75201
KRO WHOLE MILK GAL 3.49 B
SC KROGER SAVINGS 0.50-
LG EGGS 12CT 2.79 B
OLIVE OIL 16.9 OZ 6.99 B
SUBTOTAL 12.77
TAX 0.00
TOTAL 12.77
TOTAL SAVINGS 0.50
${stamp}`;
const MORE = `KROGER
BANANAS 3 LB 1.47
SUBTOTAL 1.47
TOTAL 1.47
${stamp}`;

// Reading a photo needs Claude or OCR; the test feeds the text a reader would return.
let nextText = RECEIPT;
vi.mock("@/lib/receipts/read", async () => {
  const { parseReceiptText } = await import("@/lib/receipts/parse");
  class NotAReceiptError extends Error {}
  return { NotAReceiptError, readReceipt: async () => ({ receipt: parseReceiptText(nextText), method: "ocr" as const }) };
});

const file = [{ mime: "image/jpeg", data: Buffer.alloc(400) }];

describe("finishing a trip from a scanned receipt", () => {
  const ids = { user: "u1", household: "h1", list: "l1" };
  beforeAll(async () => {
    const { getDb, schema } = await import("@/db");
    const db = await getDb();
    await db.insert(schema.users).values({ id: ids.user, email: "r@example.com", passwordHash: "x", name: "R", householdId: ids.household });
    await db.insert(schema.households).values({ id: ids.household, name: "H", inviteCode: "INVR", ownerId: ids.user });
    await db.insert(schema.householdMembers).values({ householdId: ids.household, userId: ids.user, role: "owner" });
    await db.insert(schema.shoppingLists).values({ id: ids.list, householdId: ids.household, name: "This week", createdBy: ids.user });
    const item = (id: string, label: string, canonicalId: string | null, est: number, retail: number, basis: "store" | "history" | "typical", extra: object = {}) =>
      ({ id, listId: ids.list, label, canonicalId, storeName: "Kroger", qty: 1, estPriceCents: est, retailPriceCents: retail, retailBasis: basis, unitLabel: null, ...extra });
    await db.insert(schema.shoppingListItems).values([
      item("i-milk", "Whole milk", "milk", 299, 349, "store", { unitLabel: "128 fl oz pkg" }),
      item("i-eggs", "Large eggs", "eggs", 250, 300, "history"),
      item("i-rice", "Jasmine rice", "rice", 400, 500, "typical"),
      item("i-bread", "Bread", "bread", 129, 200, "typical", { storeName: "ALDI", checked: true, checkedBy: ids.user }),
      item("i-salt", "Salt", "salt", 0, 0, "typical", { storeName: "Pantry" }),
    ]);
  });

  let receiptId = "";
  it("scans: reads the receipt, lines it up with the list, and records Kroger's prices", async () => {
    const { scanReceipt, receiptView } = await import("@/lib/services/receipts");
    const r = await scanReceipt({ userId: ids.user, householdId: ids.household, zip: "60614" }, file);
    receiptId = r.id;
    const v = await receiptView(ids.household, r.id);
    expect(v.target).toBe("list");
    expect(v.receipt).toMatchObject({ chainSlug: "kroger", chainName: "Kroger", storeZip: "75201", totalCents: 1277, listId: ids.list, status: "scanned" });
    expect(v.recon.lines.map((l) => l.listItemId)).toEqual(["i-milk", "i-eggs", null]);
    expect(v.recon.exactSavingsCents).toBe(50 + (Math.round(279 * 300 / 250) - 279));
    expect(v.recon.notBought).toEqual(["i-rice"]);

    const { getDb, schema } = await import("@/db");
    const { eq } = await import("drizzle-orm");
    const db = await getDb();
    const obs = await db.select().from(schema.priceObservations).where(eq(schema.priceObservations.source, "receipt"));
    expect(obs.map((o) => o.canonicalId).sort()).toEqual(["eggs", "milk", "olive_oil"]);
    expect(obs.every((o) => o.zip === "75201" && o.chainSlug === "kroger" && o.region === "752")).toBe(true);
    expect(v.receipt.pricesRecorded).toBe(3);
  });

  it("finishes the trip with the receipt's own totals, checks off what was bought, and keeps the rest on a new list", async () => {
    const { applyReceipt, receiptView } = await import("@/lib/services/receipts");
    const before = await receiptView(ids.household, receiptId);
    const r = await applyReceipt(ids.household, ids.user, receiptId);
    expect(r.carriedOver).toBe(2); // rice (not bought) and bread (bought at ALDI: its receipt comes next)

    const { getDb, schema } = await import("@/db");
    const { eq } = await import("drizzle-orm");
    const db = await getDb();
    const [trip] = await db.select().from(schema.trips).where(eq(schema.trips.id, r.tripId));
    expect(trip).toMatchObject({ receiptId, totalCents: 1277, taxCents: 0, savingsCents: before.recon.savingsCents, retailCents: 1277 + before.recon.savingsCents, storeNames: ["Kroger"], itemCount: 3 });

    const oldItems = await db.select().from(schema.shoppingListItems).where(eq(schema.shoppingListItems.listId, ids.list));
    const by = Object.fromEntries(oldItems.map((i) => [i.label, i]));
    expect(by["Whole milk"]).toMatchObject({ checked: true, estPriceCents: 299, retailPriceCents: 349, retailBasis: "store" });
    expect(by["Olive Oil 16.9 Oz"]).toMatchObject({ checked: true, estPriceCents: 699, canonicalId: "olive_oil" });
    const [old] = await db.select().from(schema.shoppingLists).where(eq(schema.shoppingLists.id, ids.list));
    expect(old.status).toBe("completed");

    const { activeList } = await import("@/lib/services/lists");
    const next = await activeList(ids.household);
    expect(next!.list.name).toBe("Still to buy");
    expect(next!.items.map((i) => [i.label, i.checked]).sort()).toEqual([["Bread", true], ["Jasmine rice", false]]);

    // Olive oil is a pantry staple: bought now, remembered so next week's plan doesn't buy it again.
    const pantry = await db.select().from(schema.pantryItems).where(eq(schema.pantryItems.householdId, ids.household));
    expect(pantry.map((p) => p.canonicalId)).toContain("olive_oil");

    const again = await applyReceipt(ids.household, ids.user, receiptId);
    expect(again.tripId).toBe(r.tripId); // applying twice is harmless
  });

  it("a second store's receipt lines up with the carried-over list", async () => {
    nextText = MORE;
    const { scanReceipt, receiptView } = await import("@/lib/services/receipts");
    const r = await scanReceipt({ userId: ids.user, householdId: ids.household, zip: "60614" }, file);
    const v = await receiptView(ids.household, r.id);
    expect(v.target).toBe("list");
    expect(v.items.map((i) => i.label).sort()).toEqual(["Bread", "Jasmine rice"]);
  });

  it("adds another photo to an unfinished scan, and refuses one for a finished trip", async () => {
    const { scanReceipt, receiptView, listReceipts } = await import("@/lib/services/receipts");
    const [pending] = (await listReceipts(ids.household)).filter((x) => x.status === "scanned");
    nextText = "KROGER\nAPPLES 3 LB 4.99\nTOTAL 6.46";
    await scanReceipt({ userId: ids.user, householdId: ids.household, zip: "60614" }, file, { receiptId: pending.id });
    const v = await receiptView(ids.household, pending.id);
    expect(v.receipt.parts).toBe(2);
    expect(v.receipt.items.map((i) => i.priceCents)).toEqual([147, 499]);
    expect(v.receipt.totalCents).toBe(646);
    await expect(scanReceipt({ userId: ids.user, householdId: ids.household, zip: null }, file, { receiptId })).rejects.toThrow(/already finished/);
  });

  it("deleting a scan removes its prices from history and its claim on the trip", async () => {
    const { deleteReceipt } = await import("@/lib/services/receipts");
    const { getDb, schema } = await import("@/db");
    const { eq } = await import("drizzle-orm");
    const db = await getDb();
    await deleteReceipt(ids.household, receiptId);
    const left = await db.select().from(schema.priceObservations).where(eq(schema.priceObservations.source, "receipt"));
    expect(left.some((o) => o.externalId.startsWith(`${receiptId}:`))).toBe(false);
    const [trip] = await db.select().from(schema.trips).where(eq(schema.trips.householdId, ids.household));
    expect(trip.receiptId).toBeNull();
    await expect(deleteReceipt("other-household", receiptId)).rejects.toThrow(/not found/);
  });

  it("limits scans per household per day", async () => {
    const { getDb, schema } = await import("@/db");
    const db = await getDb();
    for (let i = 0; i < 15; i++) await db.insert(schema.receipts).values({ id: `bulk-${i}`, householdId: ids.household, userId: ids.user, method: "ocr", items: [] });
    const { scanReceipt } = await import("@/lib/services/receipts");
    await expect(scanReceipt({ userId: ids.user, householdId: ids.household, zip: null }, file)).rejects.toThrow(/a lot of receipts/);
  });
});

describe("a receipt for a trip already finished by hand", () => {
  it("puts the receipt's real numbers on that trip", async () => {
    const { getDb, schema } = await import("@/db");
    const db = await getDb();
    await db.insert(schema.users).values({ id: "u2", email: "late@example.com", passwordHash: "x", name: "L", householdId: "h2" });
    await db.insert(schema.households).values({ id: "h2", name: "H2", inviteCode: "INV2", ownerId: "u2" });
    await db.insert(schema.shoppingLists).values({ id: "l2", householdId: "h2", name: "Week", createdBy: "u2" });
    await db.insert(schema.shoppingListItems).values({ id: "m2", listId: "l2", label: "Whole milk", canonicalId: "milk", storeName: "Kroger", qty: 1, estPriceCents: 299, retailPriceCents: 349, retailBasis: "store", checked: true });
    const { completeTrip } = await import("@/lib/services/lists");
    const t = await completeTrip("h2", "u2", "l2", { actualTotalCents: 2000 });
    nextText = RECEIPT;
    const { scanReceipt, receiptView, applyReceipt } = await import("@/lib/services/receipts");
    const r = await scanReceipt({ userId: "u2", householdId: "h2", zip: "75201" }, file);
    const v = await receiptView("h2", r.id);
    expect(v.target).toBe("trip");
    const done = await applyReceipt("h2", "u2", r.id);
    expect(done.tripId).toBe(t.tripId);
    const { eq } = await import("drizzle-orm");
    const [trip] = await db.select().from(schema.trips).where(eq(schema.trips.id, t.tripId));
    expect(trip).toMatchObject({ receiptId: r.id, totalCents: 1277 });
  });
});
