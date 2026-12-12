import { resolveDbConfig } from "./db-config";

/** Centralized, typed access to environment configuration with safe defaults. */
const bool = (v: string | undefined, d = false) => (v == null || v === "" ? d : ["1", "true", "yes", "on"].includes(v.toLowerCase()));

export const env = {
  get databaseUrl() {
    return resolveDbConfig().url;
  },
  get tursoAuthToken() {
    return resolveDbConfig().authToken;
  },
  get authSecret() {
    const s = process.env.AUTH_SECRET || "";
    if (s.length >= 32) return s;
    if (process.env.NODE_ENV === "production" && process.env.VERCEL) {
      throw new Error("AUTH_SECRET must be set to a random string of at least 32 characters in production");
    }
    return "dev-insecure-secret-dev-insecure-secret-0000";
  },
  get appUrl() {
    return (process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000")).replace(/\/$/, "");
  },
  get cronSecret() {
    return process.env.CRON_SECRET || "";
  },
  get adminEmails() {
    return (process.env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  },
  get dealSourceMode(): "live" | "demo" | "both" {
    const m = (process.env.DEAL_SOURCE_MODE || "both").toLowerCase();
    return m === "live" || m === "demo" ? m : "both";
  },
  kroger: {
    get clientId() { return process.env.KROGER_CLIENT_ID || ""; },
    get clientSecret() { return process.env.KROGER_CLIENT_SECRET || ""; },
    get enabled() { return Boolean(process.env.KROGER_CLIENT_ID && process.env.KROGER_CLIENT_SECRET); },
  },
  anthropic: {
    get apiKey() { return process.env.ANTHROPIC_API_KEY || ""; },
    get model() { return process.env.ANTHROPIC_MODEL || "claude-opus-5-5"; },
    /** Model that reads receipt photos; defaults to ANTHROPIC_MODEL. */
    get receiptModel() { return process.env.ANTHROPIC_RECEIPT_MODEL || process.env.ANTHROPIC_MODEL || "claude-opus-5-5"; },
    get enabled() { return Boolean(process.env.ANTHROPIC_API_KEY) && !bool(process.env.DISABLE_AI); },
  },
  stripe: {
    get secretKey() { return process.env.STRIPE_SECRET_KEY || ""; },
    get webhookSecret() { return process.env.STRIPE_WEBHOOK_SECRET || ""; },
    get priceId() { return process.env.STRIPE_PRICE_ID_PRO_MONTHLY || ""; },
    /** Optional: the yearly plan is offered only when this is set. */
    get yearlyPriceId() { return process.env.STRIPE_PRICE_ID_PRO_YEARLY || ""; },
    get enabled() { return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID_PRO_MONTHLY); },
  },
  /** Transactional email through Resend. Off (emails skipped, logged) until RESEND_API_KEY is set. */
  email: {
    get resendApiKey() { return process.env.RESEND_API_KEY || ""; },
    /** Must be on a domain verified in Resend. */
    get from() { return process.env.EMAIL_FROM || "GroceryGetter <hello@yourgrocerygetter.com>"; },
    get replyTo() { return process.env.EMAIL_REPLY_TO || "hello@yourgrocerygetter.com"; },
    get enabled() { return Boolean(process.env.RESEND_API_KEY) && !bool(process.env.DISABLE_EMAIL); },
  },
  instacart: {
    get apiKey() { return process.env.INSTACART_API_KEY || ""; },
    get affiliateId() { return process.env.INSTACART_AFFILIATE_ID || ""; },
  },
  walmart: {
    get affiliateId() { return process.env.WALMART_AFFILIATE_ID || ""; },
  },
  /**
   * Free "sandbox" upgrades (no payment) are for local development and preview deployments.
   * They are OFF on a Vercel production deployment unless BILLING_SANDBOX=1 is set explicitly,
   * so a live site without Stripe keys can never hand out Pro for free. BILLING_SANDBOX=0 turns
   * them off everywhere.
   */
  get billingSandboxAllowed() {
    const flag = process.env.BILLING_SANDBOX;
    if (flag != null && flag !== "") return bool(flag);
    return process.env.VERCEL_ENV !== "production";
  },
  get isProd() { return process.env.NODE_ENV === "production"; },
};
