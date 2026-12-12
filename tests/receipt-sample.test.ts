import { describe, expect, it } from "vitest";
import { SAMPLE_TRIP, pctOff, sampleSummary } from "@/lib/receipt-sample";

describe("landing-page sample receipt", () => {
  const s = sampleSummary();

  it("prints a saving that equals regular price minus total", () => {
    expect(s.savedCents).toBe(SAMPLE_TRIP.regCents - SAMPLE_TRIP.totalCents);
    expect(s.pct).toBe(Math.round((s.savedCents / SAMPLE_TRIP.regCents) * 100));
  });

  it("never shows more on the visible lines than the whole trip", () => {
    const shownPaid = SAMPLE_TRIP.lines.reduce((a, l) => a + l.priceCents, 0);
    const shownSaved = SAMPLE_TRIP.lines.reduce((a, l) => a + (l.regCents - l.priceCents), 0);
    expect(shownPaid).toBeLessThanOrEqual(SAMPLE_TRIP.totalCents);
    expect(shownSaved).toBeLessThanOrEqual(s.savedCents);
    expect(s.moreItems).toBe(SAMPLE_TRIP.itemCount - SAMPLE_TRIP.lines.length);
    expect(s.moreItems).toBeGreaterThan(0);
  });

  it("only shows items the product would keep: at least 20% below regular", () => {
    for (const l of SAMPLE_TRIP.lines) expect(pctOff(l.priceCents, l.regCents)).toBeGreaterThanOrEqual(20);
  });

  it("counts stores from the lines, so the header can't disagree with the receipt", () => {
    expect(s.stores).toEqual(["Jewel-Osco", "ALDI"]);
    expect(s.byStore.flatMap((g) => g.lines)).toHaveLength(SAMPLE_TRIP.lines.length);
  });
});
