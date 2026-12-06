import { describe, it, expect } from "vitest";
import { parseFlyerText } from "@/lib/ingest/pdf";
import { normalizeDeal } from "@/lib/normalize";

const SAMPLE = `
PETE'S FRESH MARKET  WEEKLY SPECIALS  Valid Wed 12/3 - Tue 12/9
Boneless Skinless Chicken Breast  $1.99 lb
Fresh Ground Beef 80% Lean  2.99/lb
Large Eggs 18 ct  $2.49
Roma Tomatoes
99¢ lb
Barilla Pasta 16 oz  2 for $3
Tide Pods 42 ct  $12.99
Kraft Shredded Cheese 8 oz  BOGO Buy One Get One FREE
Hass Avocados  4 for $5
Gallon Milk  $2.79 with card
`;

describe("flyer text parser", () => {
  const lines = parseFlyerText(SAMPLE);
  it("extracts product lines with prices, including names on the previous line", () => {
    const names = lines.map((l) => l.name.toLowerCase());
    expect(names.some((n) => n.includes("chicken breast"))).toBe(true);
    expect(names.some((n) => n.includes("roma tomatoes"))).toBe(true);
    expect(lines.find((l) => l.name.toLowerCase().includes("chicken"))).toMatchObject({ currentPrice: 1.99, postPriceText: expect.stringMatching(/lb/) });
  });
  it("handles multi-buy, cents and BOGO", () => {
    expect(lines.find((l) => /barilla/i.test(l.name))).toMatchObject({ prePriceText: "2 for", currentPrice: 3 });
    expect(lines.find((l) => /roma/i.test(l.name))?.currentPrice).toBeCloseTo(0.99);
    const bogo = lines.find((l) => /kraft/i.test(l.name))!;
    expect(bogo.prePriceText).toBe("Buy One Get One");
    expect(bogo.currentPrice).toBeNull();
  });
  it("normalizes parsed lines into priced deals and drops non-food", () => {
    const deals = lines.map((l) => normalizeDeal({ name: l.name, currentPrice: l.currentPrice, originalPrice: null, prePriceText: l.prePriceText, postPriceText: l.postPriceText, saleStory: null, flippCategory: null }));
    const chicken = deals.find((d) => d.canonicalId === "chicken_breast")!;
    expect(chicken.dealType).toBe("per_lb");
    expect(chicken.discountPct).toBeGreaterThan(0.2);
    const tide = deals.find((d, i) => /tide/i.test(lines[i].name))!;
    expect(tide.isFood).toBe(false);
    const pasta = deals.find((d) => d.canonicalId === "pasta")!;
    expect(pasta.priceCents).toBe(150);
    expect(pasta.dealType).toBe("multi");
    expect(pasta.qtyRequired).toBe(1); // "2 for $3" without "must buy" is split pricing
  });
});
