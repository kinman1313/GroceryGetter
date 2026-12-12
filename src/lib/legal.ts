/** Facts shared by the Privacy Policy and Terms of Service. Change them here, and bump LEGAL_UPDATED when the text changes. */
export const LEGAL_UPDATED = "December 11, 2026";

/** Where people reach us about privacy, billing and the terms. hello@ is the Resend-verified mailbox that sends and receives. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "hello@yourgrocerygetter.com";

/**
 * The U.S. state whose law governs the Terms, e.g. "Texas". Left unset, the governing-law sentence is omitted.
 * Set NEXT_PUBLIC_GOVERNING_LAW_STATE once decided.
 */
export const GOVERNING_LAW_STATE = process.env.NEXT_PUBLIC_GOVERNING_LAW_STATE || null;
