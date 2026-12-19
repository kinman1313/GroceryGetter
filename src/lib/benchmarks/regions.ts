/**
 * BLS publishes average prices for the U.S. city average ("0000") and the four census regions. A shopper's state picks
 * the region; the U.S. average is the fallback when the region has no series for a product (many items are published
 * nationally only).
 */
export const BLS_US = "0000";
export const BLS_REGIONS = { northeast: "0100", midwest: "0200", south: "0300", west: "0400" } as const;
export type BlsArea = (typeof BLS_REGIONS)[keyof typeof BLS_REGIONS] | typeof BLS_US;

const CENSUS_REGION: Record<string, BlsArea> = {};
const put = (area: BlsArea, states: string) => states.split(" ").forEach((s) => (CENSUS_REGION[s] = area));
put(BLS_REGIONS.northeast, "CT ME MA NH RI VT NJ NY PA");
put(BLS_REGIONS.midwest, "IL IN MI OH WI IA KS MN MO NE ND SD");
put(BLS_REGIONS.south, "DE DC FL GA MD NC SC VA WV AL KY MS TN AR LA OK TX");
put(BLS_REGIONS.west, "AZ CO ID MT NV NM UT WY AK CA HI OR WA");

/** The census region's BLS area code for a two-letter state, or null when the state is unknown. */
export function blsAreaForState(state: string | null | undefined): BlsArea | null {
  if (!state) return null;
  return CENSUS_REGION[state.trim().toUpperCase()] ?? null;
}

/** Areas to try for a shopper, most local first: their census region, then the U.S. average. */
export function blsAreasFor(state: string | null | undefined): BlsArea[] {
  const r = blsAreaForState(state);
  return r ? [r, BLS_US] : [BLS_US];
}

export const ALL_BLS_AREAS: BlsArea[] = [BLS_US, BLS_REGIONS.northeast, BLS_REGIONS.midwest, BLS_REGIONS.south, BLS_REGIONS.west];
