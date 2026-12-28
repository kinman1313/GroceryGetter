/**
 * Labels on shopping-list lines priced from Walmart's own prices (Walmart Affiliate API). The list shows Walmart's
 * price disclosure when a line carries one, so these are shared by the list builder and the list page.
 */
export const WALMART_PRICE_NOTE = "Walmart.com price";
export const WALMART_EVERYDAY_NOTE = "Walmart.com everyday price";

/** Whether a list line's detail ("2 × 12 ct @ $2.97 · … · Walmart.com price") marks it as priced from Walmart. */
export function detailHasWalmartPrice(detail: string | null | undefined): boolean {
  return (detail ?? "").split(" · ").some((part) => part === WALMART_PRICE_NOTE || part === WALMART_EVERYDAY_NOTE);
}
