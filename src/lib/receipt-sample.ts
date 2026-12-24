/**
 * The sample trip shown on the landing page. It is an illustration, labeled "Sample trip" wherever it renders,
 * so every derived number (percentages, savings, store count) is computed from these cents and never typed by hand.
 */
export type SampleLine = { label: string; store: string; priceCents: number; regCents: number };
export type SampleHouseholdSize = 1 | 2 | 4;

export type SampleTrip = {
  zip: string;
  city: string;
  days: number;
  household: SampleHouseholdSize;
  miles: number;
  /** Whole-trip figures, including the items not shown on the mockup. */
  totalCents: number;
  regCents: number;
  itemCount: number;
  lines: SampleLine[];
};

export const SAMPLE_TRIP: SampleTrip = {
  zip: "60614",
  city: "Chicago",
  days: 7,
  household: 4,
  miles: 1.8,
  totalCents: 7158,
  regCents: 11840,
  itemCount: 29,
  lines: [
    { label: "Chicken thighs 5 lb", store: "Jewel-Osco", priceCents: 495, regCents: 900 },
    { label: "Greek yogurt 32 oz", store: "Jewel-Osco", priceCents: 399, regCents: 596 },
    { label: "Ground turkey 1 lb BOGO", store: "Jewel-Osco", priceCents: 275, regCents: 550 },
    { label: "Eggs 18 ct", store: "ALDI", priceCents: 219, regCents: 353 },
    { label: "Broccoli crowns 2 lb", store: "ALDI", priceCents: 178, regCents: 302 },
    { label: "Brown rice 2 lb", store: "ALDI", priceCents: 229, regCents: 327 },
  ],
};

/** Interactive household-size variants for the landing-page receipt toggle (default remains family of 4). */
export const SAMPLE_TRIPS: Record<SampleHouseholdSize, SampleTrip> = {
  1: {
    zip: "60614",
    city: "Chicago",
    days: 7,
    household: 1,
    miles: 1.8,
    totalCents: 2642,
    regCents: 4380,
    itemCount: 12,
    lines: [
      { label: "Chicken thighs 2 lb", store: "Jewel-Osco", priceCents: 198, regCents: 360 },
      { label: "Greek yogurt 16 oz", store: "Jewel-Osco", priceCents: 229, regCents: 349 },
      { label: "Ground turkey 1 lb BOGO", store: "Jewel-Osco", priceCents: 275, regCents: 550 },
      { label: "Eggs 12 ct", store: "ALDI", priceCents: 169, regCents: 279 },
      { label: "Broccoli crowns 1 lb", store: "ALDI", priceCents: 89, regCents: 151 },
      { label: "Brown rice 1 lb", store: "ALDI", priceCents: 129, regCents: 189 },
    ],
  },
  2: {
    zip: "60614",
    city: "Chicago",
    days: 7,
    household: 2,
    miles: 1.8,
    totalCents: 4186,
    regCents: 6970,
    itemCount: 18,
    lines: [
      { label: "Chicken thighs 3 lb", store: "Jewel-Osco", priceCents: 297, regCents: 540 },
      { label: "Greek yogurt 32 oz", store: "Jewel-Osco", priceCents: 399, regCents: 596 },
      { label: "Ground turkey 1 lb BOGO", store: "Jewel-Osco", priceCents: 275, regCents: 550 },
      { label: "Eggs 12 ct", store: "ALDI", priceCents: 169, regCents: 279 },
      { label: "Broccoli crowns 1.5 lb", store: "ALDI", priceCents: 134, regCents: 226 },
      { label: "Brown rice 2 lb", store: "ALDI", priceCents: 229, regCents: 327 },
    ],
  },
  4: SAMPLE_TRIP,
};

/** Percent off the regular price, rounded to a whole number. */
export const pctOff = (priceCents: number, regCents: number) =>
  regCents > 0 ? Math.round(((regCents - priceCents) / regCents) * 100) : 0;

/** Everything the mockup prints that is derived from the sample, so the copy can never drift from the math. */
export function sampleSummary(trip: SampleTrip = SAMPLE_TRIP) {
  const savedCents = trip.regCents - trip.totalCents;
  const stores = [...new Set(trip.lines.map((l) => l.store))];
  return {
    savedCents,
    pct: pctOff(trip.totalCents, trip.regCents),
    stores,
    moreItems: trip.itemCount - trip.lines.length,
    byStore: stores.map((store) => ({ store, lines: trip.lines.filter((l) => l.store === store) })),
  };
}
