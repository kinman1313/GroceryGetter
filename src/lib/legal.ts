/** Facts shared by the Privacy Policy and Terms of Service. Change them here, and bump LEGAL_UPDATED when the text changes. */
export const LEGAL_UPDATED = "December 12, 2026";

/** Where people reach us about privacy, billing and the terms. hello@ is the Resend-verified mailbox that sends and receives. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "hello@yourgrocerygetter.com";

/**
 * The U.S. state whose law governs the Terms, e.g. "Texas". Left unset, the governing-law sentence is omitted.
 * Set NEXT_PUBLIC_GOVERNING_LAW_STATE once decided.
 */
export const GOVERNING_LAW_STATE = process.env.NEXT_PUBLIC_GOVERNING_LAW_STATE || null;

/**
 * The one statement of how sponsorships and affiliate links work. The Terms, Privacy Policy and Pricing page all use these
 * sentences so they cannot disagree. Keep them true to the code: a sponsor is shown only when its own product is the cheapest
 * option found for that item (planner/pricing.ts), a sponsorship can nudge which recipe is picked (solver sponsorBoost),
 * it never changes a price shown, and sponsors only ever get aggregate counts (recordImpressions).
 */
export const SPONSORSHIP_POLICY = {
  terms: "Brands can pay to have their product considered for plans. A sponsored product appears only when it is already the lowest-priced option we found for that item, and it is always labeled \"Sponsored\". A sponsorship can make a recipe slightly more likely to be picked, but it never changes a price we show.",
  privacy: "Brands that sponsor a product receive only aggregate counts of how often it appeared in plans. They never receive your personal information or anything about your household.",
  pricingFaq: "No. We make money from Pro, from brands that pay to have a product considered for plans (labeled \"Sponsored\", and only when it is already the lowest-priced option we found), and from affiliate commissions on some Instacart and Walmart orders you start from your list. Sending a list to Kroger earns us nothing. Sponsors and retailers never see who you are.",
  privacyShort: "we don't show ad-network ads, and the only paid placement is a product a brand sponsors: it is labeled \"Sponsored\" and shown only when it is already the lowest-priced option we found",
  listCommission: "We may earn a commission on some Instacart and Walmart orders; it never changes the prices we show.",
} as const;
