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
  /**
   * Whether sample (demo) circulars may be created or shown. Never on the live site or against the
   * production database (a remote Turso URL), so real shoppers only ever see real ads. Local
   * development, tests and the offline e2e smoke run keep them. Off on Vercel production with no override;
   * elsewhere ALLOW_DEMO_DEALS=1 or 0 overrides the database check.
   */
  get demoDealsAllowed(): boolean {
    if (process.env.VERCEL_ENV === "production") return false;
    const o = (process.env.ALLOW_DEMO_DEALS || "").toLowerCase();
    if (o) return ["1", "true", "yes", "on"].includes(o);
    return !/^(libsql|https?|wss?):\/\//i.test(resolveDbConfig().url);
  },
  get dealSourceMode(): "live" | "demo" | "both" {
    if (!this.demoDealsAllowed) return "live";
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
  /**
   * Instacart Developer Platform. Every key (dev and production) starts with "keys.", so the server can't be
   * guessed from the key: INSTACART_ENV picks it, defaulting to production only on a Vercel production deploy.
   * Affiliate attribution is NOT configured here: once the production key is approved and the Impact account is
   * linked, Instacart appends the tracking parameters to products_link_url itself. Adding our own breaks it.
   */
  instacart: {
    get apiKey() { return process.env.INSTACART_API_KEY || ""; },
    get environment(): "production" | "development" {
      const v = (process.env.INSTACART_ENV || "").toLowerCase();
      if (v === "production" || v === "prod") return "production";
      if (v === "development" || v === "dev") return "development";
      return process.env.VERCEL_ENV === "production" ? "production" : "development";
    },
    get host() { return this.environment === "production" ? "https://connect.instacart.com" : "https://connect.dev.instacart.tools"; },
    /** Set to 1 once Impact shows Instacart conversions; until then the admin console counts $0 commission. */
    get affiliateActive() { return bool(process.env.INSTACART_AFFILIATE_ACTIVE); },
  },
  /**
   * Walmart affiliate program on Impact. WALMART_AFFILIATE_ID is the Impact publisher (media partner) ID.
   * WALMART_TRACKING_URL, if set, is a text-link URL copied from Impact (https://goto.walmart.com/c/<pub>/<ad>/9383)
   * and wins over the ID, so a different ad ID from the Impact dashboard needs no code change.
   */
  walmart: {
    get affiliateId() { return (process.env.WALMART_AFFILIATE_ID || "").trim(); },
    get trackingUrl() { return (process.env.WALMART_TRACKING_URL || "").trim(); },
    get enabled() { return Boolean(this.affiliateId || this.trackingUrl); },
  },
  /**
   * Walmart Affiliate API (walmart.io): product search and store locator, used to price plans from Walmart's own
   * current prices. Needs an approved Walmart affiliate account (WALMART_AFFILIATE_ID above) plus a walmart.io app:
   * WALMART_CONSUMER_ID (from the walmart.io dashboard), WALMART_PRIVATE_KEY (the RSA private key whose public half
   * was uploaded there; PEM, PEM with \n escapes, or base64 of either) and WALMART_KEY_VERSION (shown next to the key,
   * default 1). WALMART_FOOD_CATEGORY_ID narrows searches to Food (default 976759; set it to "none" to search all).
   * Off until both the consumer ID and key are set.
   */
  walmartApi: {
    get consumerId() { return (process.env.WALMART_CONSUMER_ID || "").trim(); },
    get privateKey() { return process.env.WALMART_PRIVATE_KEY || ""; },
    get keyVersion() { return (process.env.WALMART_KEY_VERSION || "1").trim(); },
    get foodCategoryId() {
      const v = (process.env.WALMART_FOOD_CATEGORY_ID ?? "976759").trim();
      return v.toLowerCase() === "none" ? "" : v;
    },
    get enabled() { return Boolean((process.env.WALMART_CONSUMER_ID || "").trim() && (process.env.WALMART_PRIVATE_KEY || "").trim()); },
  },
  /**
   * Government price benchmarks (src/lib/benchmarks). Everything here is OFF unless switched on, and fetching is
   * separate from using: a source can be collected for a while and looked at in the admin console before any
   * shopper-facing number depends on it.
   *
   * - BENCHMARKS_BLS=1 + BLS_API_KEY: collect BLS CPI average retail prices (monthly, by census region).
   * - BENCHMARKS_USDA=1 + USDA_MARS_API_KEY: collect USDA AMS weekly retail feature (advertised sale) prices.
   * - BENCHMARK_TYPICAL_PRICES=1: use the BLS regional average as the "typical" price that savings fall back to
   *   when an ad prints no regular price and the store has no price history. Never overrides a store's own price.
   * - BENCHMARK_SALE_PRICES=1: show the USDA average advertised price beside matching deals. Never used as a
   *   regular price: it is an average SALE price.
   */
  benchmarks: {
    get blsApiKey() { return (process.env.BLS_API_KEY || "").trim(); },
    get usdaApiKey() { return (process.env.USDA_MARS_API_KEY || "").trim(); },
    get blsEnabled() { return bool(process.env.BENCHMARKS_BLS) && Boolean((process.env.BLS_API_KEY || "").trim()); },
    get usdaEnabled() { return bool(process.env.BENCHMARKS_USDA) && Boolean((process.env.USDA_MARS_API_KEY || "").trim()); },
    get useTypical() { return bool(process.env.BENCHMARK_TYPICAL_PRICES); },
    get useSale() { return bool(process.env.BENCHMARK_SALE_PRICES); },
    /** USDA retail report slug IDs to collect (comma separated). Defaults: specialty crops, beef, eggs. */
    get usdaReports(): string[] {
      const v = (process.env.USDA_RETAIL_REPORTS || "").split(",").map((s) => s.trim()).filter((s) => /^\d+$/.test(s));
      return v.length ? v : ["3324", "3228", "2757"];
    },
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
