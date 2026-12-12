import { afterEach, describe, expect, it } from "vitest";
import { env } from "@/lib/env";
import { COMMISSION_RATE, instacartLineItems, walmartTrackedUrl } from "@/lib/services/cart";

const row = (label: string, qty: number, unitLabel: string | null, extra: Partial<{ checked: boolean; storeName: string | null }> = {}) => ({ label, qty, unitLabel, checked: false, storeName: "Jewel-Osco", ...extra });

describe("Instacart line items", () => {
  it("sends package count plus total size as line_item_measurements, never the deprecated quantity/unit", () => {
    const [chicken, milk, bananas] = instacartLineItems([row("Chicken thighs", 2, "16 oz pkg"), row("Milk", 1, "128 fl oz"), row("Bananas", 3, "ea")]);
    expect(chicken).toEqual({ name: "Chicken thighs", display_text: "Chicken thighs (16 oz pkg)", line_item_measurements: [{ quantity: 2, unit: "package" }, { quantity: 32, unit: "ounce" }] });
    expect(milk.line_item_measurements).toEqual([{ quantity: 1, unit: "package" }, { quantity: 128, unit: "fl oz ounce" }]);
    expect(bananas).toEqual({ name: "Bananas", display_text: "Bananas", line_item_measurements: [{ quantity: 3, unit: "each" }] });
    for (const li of [chicken, milk, bananas]) { expect(li).not.toHaveProperty("quantity"); expect(li).not.toHaveProperty("unit"); }
  });

  it("converts pounds, skips checked, pantry and zero-qty rows, and caps at 100 items", () => {
    expect(instacartLineItems([row("Ground beef", 1.4, "1 lb")])[0].line_item_measurements).toEqual([{ quantity: 1, unit: "package" }, { quantity: 1, unit: "pound" }]);
    expect(instacartLineItems([row("Rice", 1, "pantry", { storeName: "Pantry" }), row("Eggs", 1, "12 ct", { checked: true }), row("Salt", 0, null)])).toEqual([]);
    expect(instacartLineItems(Array.from({ length: 140 }, (_, i) => row(`Item ${i}`, 1, null)))).toHaveLength(100);
  });
});

describe("Instacart environment", () => {
  const saved = { ...process.env };
  afterEach(() => { process.env = { ...saved }; });
  it("does not guess the server from the key prefix", () => {
    process.env.INSTACART_API_KEY = "keys.abc"; delete process.env.INSTACART_ENV; delete process.env.VERCEL_ENV;
    expect(env.instacart.host).toBe("https://connect.dev.instacart.tools");
    process.env.VERCEL_ENV = "production";
    expect(env.instacart.host).toBe("https://connect.instacart.com");
    process.env.INSTACART_ENV = "development";
    expect(env.instacart.host).toBe("https://connect.dev.instacart.tools");
  });
});

describe("Walmart tracking link", () => {
  const target = "https://www.walmart.com/search?q=milk%20eggs";
  it("returns the bare link without an affiliate account", () => {
    expect(walmartTrackedUrl(target, { affiliateId: "", trackingUrl: "" })).toBe(target);
    expect(walmartTrackedUrl(target, { affiliateId: "not-a-number", trackingUrl: "" })).toBe(target);
  });
  it("builds the Impact link from the publisher ID with no placeholder source id", () => {
    const u = new URL(walmartTrackedUrl(target, { affiliateId: "1234567", trackingUrl: "" }, "clk_1"));
    expect(u.origin + u.pathname).toBe("https://goto.walmart.com/c/1234567/568844/9383");
    expect(u.searchParams.get("veh")).toBe("aff");
    expect(u.searchParams.get("subId1")).toBe("clk_1");
    expect(u.searchParams.get("u")).toBe(target);
    expect(u.searchParams.has("sourceid")).toBe(false);
  });
  it("prefers a tracking URL copied from Impact and rejects non-Walmart hosts", () => {
    const u = new URL(walmartTrackedUrl(target, { affiliateId: "1", trackingUrl: "https://goto.walmart.com/c/7654321/1111/9383" }));
    expect(u.pathname).toBe("/c/7654321/1111/9383");
    expect(u.searchParams.get("u")).toBe(target);
    expect(walmartTrackedUrl(target, { affiliateId: "", trackingUrl: "https://evil.example.com/c/1/2/3" })).toBe(target);
  });
});

it("never counts commission for Kroger cart adds", () => {
  expect(COMMISSION_RATE.kroger).toBe(0);
});
