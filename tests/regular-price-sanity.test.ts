import { describe, it, expect } from "vitest";
import { regularUnitPrice, regularIsPlausible, MAX_REGULAR_VS_TYPICAL } from "@/lib/planner/pricing";
import type { PlanDeal } from "@/lib/planner/types";

// Chips: typical $0.42 per oz.
const chips = { baselinePricePerUnitMicros: 420_000 };
const deal = (over: Partial<PlanDeal>): PlanDeal => ({ source: "flipp", priceCents: 250, pricePerUnitMicros: 250_000, originalPriceCents: null, historyRegularCents: null, ...over } as PlanDeal);

describe("savings are never measured against an absurd regular price", () => {
  it("believes a normal printed regular price", () => {
    const r = regularUnitPrice(chips, deal({ originalPriceCents: 449 }));
    expect(r.basis).toBe("store");
    expect(r.micros).toBe(Math.round((250_000 * 449) / 250));
  });
  it("ignores a $22 'regular price' on a $2.50 bag of chips and uses the typical price", () => {
    const r = regularUnitPrice(chips, deal({ originalPriceCents: 2200 }));
    expect(r.basis).toBe("typical");
    expect(r.micros).toBe(chips.baselinePricePerUnitMicros);
  });
  it("ignores an absurd learned price too, but still uses a believable one", () => {
    expect(regularUnitPrice(chips, deal({ historyRegularCents: 2200 })).basis).toBe("typical");
    expect(regularUnitPrice(chips, deal({ historyRegularCents: 399 })).basis).toBe("history");
  });
  it("the limit is three times the typical unit price", () => {
    expect(MAX_REGULAR_VS_TYPICAL).toBe(3);
    expect(regularIsPlausible(1_260_000, 420_000)).toBe(true);
    expect(regularIsPlausible(1_260_001, 420_000)).toBe(false);
  });
});
