import { describe, expect, it } from "vitest";
import { barcodeBars, fit, qtyPrefix, receiptLines, tape, topLines } from "@/lib/receipt";

const item = (label: string, over: Partial<{ qty: number; unitLabel: string | null; storeName: string | null; estPriceCents: number; retailPriceCents: number; checked: boolean }> = {}) => ({
  label, qty: 1, unitLabel: null, storeName: "Fiesta Mart – Plano", estPriceCents: 100, retailPriceCents: 150, checked: true, ...over,
});

describe("receiptLines", () => {
  it("prints only what was checked off, never pantry items", () => {
    const lines = receiptLines([item("Eggs"), item("Milk", { checked: false }), item("Rice", { storeName: "Pantry" })]);
    expect(lines.map((l) => l.label)).toEqual(["Eggs"]);
  });

  it("falls back to every non-pantry item when nothing was checked, matching completeTrip", () => {
    const lines = receiptLines([item("Eggs", { checked: false }), item("Milk", { checked: false }), item("Rice", { storeName: "Pantry", checked: false })]);
    expect(lines.map((l) => l.label)).toEqual(["Eggs", "Milk"]);
  });

  it("shortens store names to the chain and never prints a negative saving", () => {
    const [l] = receiptLines([item("Eggs", { estPriceCents: 300, retailPriceCents: 250 })]);
    expect(l.storeName).toBe("Fiesta Mart");
    expect(l.retailCents).toBe(300);
    expect(receiptLines([item("Eggs", { storeName: null })])[0].storeName).toBe("Any store");
  });
});

describe("receipt formatting", () => {
  it("picks the biggest savings first", () => {
    const lines = receiptLines([item("A", { estPriceCents: 100, retailPriceCents: 120 }), item("B", { estPriceCents: 100, retailPriceCents: 400 }), item("C", { estPriceCents: 900, retailPriceCents: 900 })]);
    expect(topLines(lines, 2).map((l) => l.label)).toEqual(["B", "A"]);
    expect(topLines(lines, 0)).toEqual([]);
  });

  it("prints register-tape money and fixed-width labels", () => {
    expect(tape(10931)).toBe("109.31");
    expect(tape(123456)).toBe("1,234.56");
    expect(fit("Boneless chicken breast", 12)).toBe("BONELESS CH.");
    expect(fit("eggs", 12)).toBe("EGGS");
    expect(qtyPrefix(1)).toBe("");
    expect(qtyPrefix(2)).toBe("2 @ ");
    expect(qtyPrefix(1.5)).toBe("1.5 @ ");
  });

  it("draws the same barcode for the same trip and a different one for another", () => {
    const a = barcodeBars("pvflex01");
    expect(a).toEqual(barcodeBars("pvflex01"));
    expect(a).not.toEqual(barcodeBars("2qgxkunw"));
    expect(a).toHaveLength(46);
    expect(a.every((w) => w >= 1 && w <= 4)).toBe(true);
  });
});
