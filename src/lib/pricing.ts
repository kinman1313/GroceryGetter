/** Pro prices as shown in the app. Safe to import from client components (no Stripe SDK). */
export const PRO_PRICE_CENTS = 500;
export const PRO_YEARLY_PRICE_CENTS = 4999;
export type BillingInterval = "month" | "year";
/** What a year of Pro costs less than twelve months, in whole dollars ($60 - $49.99 = $10). */
export const PRO_YEARLY_SAVINGS_DOLLARS = Math.round((PRO_PRICE_CENTS * 12 - PRO_YEARLY_PRICE_CENTS) / 100);
export const PRO_YEARLY_LABEL = `$${(PRO_YEARLY_PRICE_CENTS / 100).toFixed(2)}`;
