import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expandReceiptName, mergeReceipts, parseReceiptText, readQuality, paidCents } from "@/lib/receipts/parse";
import { reconcile, type ListItemLike } from "@/lib/receipts/reconcile";
import { receiptObservations } from "@/lib/receipts/prices";
import { learnRegularPrice } from "@/lib/prices/history";

const NOW = Date.UTC(2026, 11, 12, 15);
const fixture = (name: string) => parseReceiptText(readFileSync(path.join(__dirname, "fixtures/receipts", `${name}.txt`), "utf8"), { now: NOW });

describe("expandReceiptName", () => {
  it("turns register shorthand into words the catalog knows", () => {
    expect(expandReceiptName("GV WHL MLK GAL")).toBe("great value whole milk 1 gal");
    expect(expandReceiptName("BNLS SKNLS CHKN BRST")).toBe("boneless skinless chicken breast");
    expect(expandReceiptName("LG EGGS 18CT")).toBe("large eggs 18 ct");
    expect(expandReceiptName("2 LB GRD BF")).toBe("2 lb ground beef");
  });
});

describe("parseReceiptText", () => {
  it("reads a Walmart receipt: UPCs and tax flags dropped, weight attached, totals found, the paper towels marked non-food", () => {
    const r = fixture("walmart");
    expect(r.storeName).toBe("Walmart");
    expect(r.storeZip).toBe("75013");
    expect(new Date(r.purchasedAt!).toISOString().slice(0, 10)).toBe("2026-12-10");
    expect(r.items.map((i) => i.name)).toEqual(["great value whole milk 1 gal", "bananas", "great value large eggs 18 ct", "chicken breast boneless", "tortilla chips", "paper towels"]);
    expect(r.items[1].weightLb).toBe(2.31);
    expect(r.items[5].isFood).toBe(false);
    expect([r.subtotalCents, r.taxCents, r.totalCents]).toEqual([2961, 66, 3027]);
    expect(readQuality(r).quality).toBe("exact");
  });

  it("reads a Kroger receipt: savings lines land on their item, a name on its own line takes the weight and price under it", () => {
    const r = fixture("kroger");
    expect(r.items.map((i) => [i.name, i.priceCents, i.discountCents, i.qty, i.weightLb])).toEqual([
      ["kroger whole milk 1 gal", 349, 50, 1, null],
      ["boneless skinless chicken breast", 758, 228, 1, 1.52],
      ["yoplait yogurt", 250, 0, 2, null],
      ["large eggs 12 ct", 279, 0, 1, null],
    ]);
    expect(r.totalCents).toBe(1358);
    expect(r.printedSavingsCents).toBe(278);
    expect(readQuality(r).quality).toBe("exact");
  });

  it("ignores card, tender and change lines after the total", () => {
    const r = parseReceiptText("STORE\nAPPLES 2.00\nTOTAL 2.00\nVISA 2.00\nCHANGE 0.00\nCASH BACK 20.00", { now: NOW });
    expect(r.items).toHaveLength(1);
  });

  it("joins two photos of a long receipt without counting the overlap twice", () => {
    const top = parseReceiptText("ALDI\nMILK 2.89\nEGGS 18CT 3.25\nBREAD 1.29", { now: NOW });
    const bottom = parseReceiptText("EGGS 18CT 3.25\nBREAD 1.29\nBANANAS 0.29\nSUBTOTAL 7.72\nTOTAL 7.72", { now: NOW });
    const m = mergeReceipts(top, bottom);
    expect(m.items.map((i) => i.priceCents)).toEqual([289, 325, 129, 29]);
    expect(m.totalCents).toBe(772);
    expect(readQuality(m).quality).toBe("exact");
  });
});

const li = (over: Partial<ListItemLike> & { id: string }): ListItemLike => ({ canonicalId: null, label: "x", qty: 1, estPriceCents: 0, retailPriceCents: 0, retailBasis: "typical", storeName: "Kroger", checked: false, ...over });

describe("reconcile", () => {
  const list = [
    li({ id: "milk", canonicalId: "milk", label: "Whole milk", estPriceCents: 299, retailPriceCents: 349, retailBasis: "store" }),
    li({ id: "chicken", canonicalId: "chicken_breast", label: "Chicken breast", estPriceCents: 760, retailPriceCents: 900, retailBasis: "typical" }),
    li({ id: "eggs", canonicalId: "eggs", label: "Large eggs", estPriceCents: 250, retailPriceCents: 300, retailBasis: "history" }),
    li({ id: "rice", canonicalId: "rice", label: "Jasmine rice", estPriceCents: 400, retailPriceCents: 500 }),
    li({ id: "salt", canonicalId: "salt", label: "Salt", storeName: "Pantry" }),
  ];

  it("uses the receipt's own printed total when it is bigger than the discounts tied to lines, and adds nothing from the list", () => {
    const r = fixture("kroger");
    const rec = reconcile({ ...r, printedSavingsCents: 400 }, list);
    expect(rec.usedPrintedTotal).toBe(true);
    expect(rec.savingsCents).toBe(400);
    expect(rec.estimatedSavingsCents).toBe(0);
  });

  it("measures each line against the strongest basis: the receipt's printed discount, then the list's deal, never a guess", () => {
    const rec = reconcile(fixture("kroger"), list);
    const by = Object.fromEntries(rec.lines.map((l) => [l.name, l]));
    expect(by["kroger whole milk 1 gal"]).toMatchObject({ listItemId: "milk", paidCents: 299, regularCents: 349, basis: "receipt" });
    expect(by["boneless skinless chicken breast"]).toMatchObject({ listItemId: "chicken", paidCents: 530, regularCents: 758, basis: "receipt" });
    // Eggs were planned at $2.50 from a deal measured against the store's own history; $2.79 paid is within the band.
    expect(by["large eggs 12 ct"]).toMatchObject({ listItemId: "eggs", paidCents: 279, basis: "history", regularCents: Math.round(279 * 300 / 250) });
    expect(by["yoplait yogurt"]).toMatchObject({ listItemId: null, basis: null, regularCents: 250 });
    expect(rec.exactSavingsCents).toBe(50 + 228 + (Math.round(279 * 300 / 250) - 279));
    expect(rec.estimatedSavingsCents).toBe(0);
    expect(rec.totalCents).toBe(1358);
    expect(rec.plan).toMatchObject({ itemsBought: 3, itemsOnList: 4 });
    expect(rec.unplanned).toEqual({ count: 1, cents: 250 });
    expect(rec.notBought).toEqual(["rice"]);
  });

  it("claims no saving when the paid price is far from the planned sale price (sale missed or a different size)", () => {
    const rec = reconcile(parseReceiptText("STORE\nLARGE EGGS 12CT 4.99\nTOTAL 4.99", { now: NOW }), list);
    expect(rec.lines[0]).toMatchObject({ listItemId: "eggs", basis: null, regularCents: 499 });
    expect(rec.savingsCents).toBe(0);
  });

  it("marks savings measured against typical prices as estimated", () => {
    const rec = reconcile(parseReceiptText("STORE\nJASMINE RICE 4.10\nTOTAL 4.10", { now: NOW }), list);
    expect(rec.lines[0].basis).toBe("typical");
    expect(rec.estimatedSavingsCents).toBe(Math.round(410 * 500 / 400) - 410);
    expect(rec.exactSavingsCents).toBe(0);
  });
});

describe("receipt prices for history", () => {
  const ctx = { receiptId: "r1", chainSlug: "aldi", chainName: "ALDI", zip: "75023", now: NOW };

  it("records full-price lines as the store's shelf price, with a known size only", () => {
    const r = fixture("aldi");
    const rows = receiptObservations(r, reconcile(r, []), ctx);
    const by = Object.fromEntries(rows.map((o) => [o.canonicalId, o]));
    expect(Object.keys(by).sort()).toEqual(["chicken_breast", "eggs", "milk"]); // bananas: no size on the receipt
    expect(by.milk).toMatchObject({ source: "receipt", externalId: "r1:0", region: "750", priceCents: 289, packageQty: 128, packageUnit: "floz", dealType: "regular" });
    expect(by.milk.regularPerUnitMicros).toBe(by.milk.pricePerUnitMicros);
    expect(by.eggs).toMatchObject({ packageQty: 18, packageUnit: "ct", weekKey: expect.any(String) });
  });

  it("records the printed regular price under a discounted line, and per-pound prices for weighed items", () => {
    const r = fixture("kroger");
    const rows = receiptObservations(r, reconcile(r, []), { ...ctx, chainSlug: "kroger", chainName: "Kroger", zip: "75201" });
    const chicken = rows.find((o) => o.canonicalId === "chicken_breast")!;
    expect(chicken).toMatchObject({ packageQty: 16, packageUnit: "oz", dealType: "save_amount", priceCents: Math.round(530 / 1.52), originalPriceCents: Math.round(758 / 1.52) });
    expect(chicken.regularPerUnitMicros!).toBeGreaterThan(chicken.pricePerUnitMicros!);
  });

  it("records nothing from a receipt that didn't read cleanly, an old one, or an implausible price", () => {
    const r = fixture("aldi");
    expect(receiptObservations({ ...r, subtotalCents: 9999 }, reconcile({ ...r, subtotalCents: 9999 }, []), ctx)).toEqual([]);
    expect(receiptObservations(r, reconcile(r, []), { ...ctx, now: NOW + 90 * 86400000 })).toEqual([]);
    const silly = parseReceiptText("ALDI\nMILK 1 GAL 28.90\nSUBTOTAL 28.90\nTOTAL 28.90", { now: NOW });
    expect(receiptObservations(silly, reconcile(silly, []), ctx)).toEqual([]);
  });

  it("uses the planned deal's size when the receipt has none and the planned price was paid", () => {
    const r = parseReceiptText("ALDI\nBANANAS 0.58\nSUBTOTAL 0.58\nTOTAL 0.58", { now: NOW });
    const rec = reconcile(r, []);
    expect(receiptObservations(r, rec, ctx)).toEqual([]);
    const rows = receiptObservations(r, rec, { ...ctx, plannedSize: new Map([[0, "2 lb"]]) });
    expect(rows[0]).toMatchObject({ canonicalId: "bananas", packageQty: 32, packageUnit: "oz" });
  });

  it("paidCents never goes below zero", () => {
    expect(paidCents({ priceCents: 100, discountCents: 150 })).toBe(0);
  });
});

describe("learning regular prices from receipts", () => {
  const obs = (weekKey: string, micros: number, source = "receipt") => ({ weekKey, pricePerUnitMicros: micros, regularPerUnitMicros: micros, packageQty: 128, packageUnit: "floz", source });
  const now = { weekKey: "2026-12-09", pricePerUnitMicros: 18_000, packageQty: 128, packageUnit: "floz" };

  it("one shopper's receipt is not enough on its own; two agreeing receipts set the regular price", () => {
    expect(learnRegularPrice(now, [obs("2026-11-25", 22_500)])).toBeNull();
    const two = learnRegularPrice(now, [obs("2026-11-25", 22_500), obs("2026-11-18", 22_600)]);
    expect(two).toMatchObject({ method: "printed", micros: 22_550 });
  });

  it("an ad's equal 'regular' is still not a regular price; only receipts count paid-at-full-price", () => {
    expect(learnRegularPrice(now, [obs("2026-11-25", 22_500, "flipp"), obs("2026-11-18", 22_500, "flipp")])).toBeNull();
  });
});
