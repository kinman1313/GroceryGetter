import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { env } from "@/lib/env";
import { DAY_MS, PRO_REFERRAL_MONTHS } from "@/lib/auth/access";
import { PRO_PRICE_CENTS, type BillingInterval } from "@/lib/pricing";
import { track } from "./events";
import { UserError } from "./users";

export { PRO_PRICE_CENTS, PRO_YEARLY_PRICE_CENTS, PRO_YEARLY_SAVINGS_DOLLARS, PRO_YEARLY_LABEL, type BillingInterval } from "@/lib/pricing";
export const PRO_FEATURES = [
  "AI 7-day meal plan built from this week's discounts",
  "Macro tracking against your targets",
  "Aisle-by-aisle list, grouped per store",
  "Meal-plan regeneration that uses your pantry",
  "One-tap cart handoff to Instacart, Walmart and Kroger",
];

let stripeClient: Stripe | null = null;
export function stripe(): Stripe {
  if (!env.stripe.enabled) throw new UserError(503, "Stripe is not configured");
  if (!stripeClient) stripeClient = new Stripe(env.stripe.secretKey, { appInfo: { name: "GroceryGetter", version: "1.0.0" } });
  return stripeClient;
}

export type BillingMode = "stripe" | "sandbox" | "off";
/** stripe: real checkout. sandbox: instant free upgrades (dev/preview only). off: Pro can't be bought yet. */
export const billingMode = (): BillingMode => (env.stripe.enabled ? "stripe" : env.billingSandboxAllowed ? "sandbox" : "off");

/** The yearly plan needs its own Stripe price; sandbox billing always offers it. */
export function yearlyAvailable(mode: BillingMode = billingMode()): boolean {
  return mode === "sandbox" || (mode === "stripe" && Boolean(env.stripe.yearlyPriceId));
}

/**
 * Subscribing during the free trial (or earned referral Pro time) keeps the days that are left:
 * Stripe starts billing when the window ends. Stripe requires trial_end between 48h and 730 days out.
 */
export function checkoutTrialEnd(user: Pick<User, "trialEndsAt">, now: number): number | undefined {
  if (user.trialEndsAt == null || user.trialEndsAt - now < 49 * 3600000) return undefined;
  const clamped = Math.min(user.trialEndsAt, now + 720 * DAY_MS);
  return Math.floor(clamped / 1000);
}

/** Applies a 2-month Pro balance credit (-$10.00) to an active Stripe subscriber so future invoices are discounted automatically. */
export async function applyStripeReferralCredit(customerId: string, referredName: string): Promise<boolean> {
  if (billingMode() !== "stripe") return false;
  const creditCents = PRO_PRICE_CENTS * PRO_REFERRAL_MONTHS;
  await stripe().customers.createBalanceTransaction(customerId, {
    amount: -creditCents,
    currency: "usd",
    description: `GroceryGetter referral reward (${PRO_REFERRAL_MONTHS} free months of Pro — ${referredName} joined)`,
  });
  return true;
}

export async function createCheckout(user: User, interval: BillingInterval = "month"): Promise<{ url: string }> {
  if (interval === "year" && !yearlyAvailable()) throw new UserError(400, "The yearly plan isn't available yet. Choose monthly for now.");
  const s = stripe();
  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const c = await s.customers.create({ email: user.email, name: user.name, metadata: { userId: user.id } });
    customerId = c.id;
    const db = await getDb();
    await db.update(schema.users).set({ stripeCustomerId: customerId }).where(eq(schema.users.id, user.id));
  }
  const trialEnd = checkoutTrialEnd(user, Date.now());
  const session = await s.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: interval === "year" ? env.stripe.yearlyPriceId : env.stripe.priceId, quantity: 1 }],
    success_url: `${env.appUrl}/app?upgraded=1`,
    cancel_url: `${env.appUrl}/pricing?canceled=1`,
    allow_promotion_codes: true,
    custom_text: {
      submit: { message: `By subscribing you agree to our Terms of Service (${env.appUrl}/terms) and Privacy Policy (${env.appUrl}/privacy).` },
    },
    client_reference_id: user.id,
    subscription_data: { metadata: { userId: user.id }, ...(trialEnd ? { trial_end: trialEnd } : {}) },
  });
  if (!session.url) throw new UserError(500, "Stripe did not return a checkout URL");
  await track(user.id, "billing.checkout_started", { mode: "stripe", interval, keepsTrial: Boolean(trialEnd) });
  return { url: session.url };
}

export async function createPortal(user: User): Promise<{ url: string }> {
  if (!user.stripeCustomerId) throw new UserError(400, "No billing account yet");
  const session = await stripe().billingPortal.sessions.create({ customer: user.stripeCustomerId, return_url: `${env.appUrl}/app/settings` });
  return { url: session.url };
}

/**
 * Account deletion: cancel every live subscription now, so a deleted account is never billed again.
 * Throws if Stripe can't be reached, so the account isn't deleted while a subscription would keep charging.
 */
export async function cancelSubscriptionsForDeletion(user: Pick<User, "stripeCustomerId">): Promise<number> {
  if (!user.stripeCustomerId || billingMode() !== "stripe") return 0;
  const s = stripe();
  let cancelled = 0;
  try {
    for await (const sub of s.subscriptions.list({ customer: user.stripeCustomerId, status: "all", limit: 100 })) {
      if (["canceled", "incomplete_expired"].includes(sub.status)) continue;
      await s.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
      cancelled++;
    }
  } catch (err) {
    if ((err as { code?: string })?.code === "resource_missing") return cancelled;
    throw new UserError(502, "We couldn't cancel your subscription with Stripe. Please try again, or cancel it in Manage subscription first.");
  }
  return cancelled;
}

/**
 * Idempotent webhook processing: subscription lifecycle → users.plan. An event is recorded as handled
 * only after it was applied, so a failure returns 500 and Stripe's retry gets another go.
 */
export async function handleStripeEvent(rawBody: string, signature: string | null): Promise<{ received: true; type: string; duplicate?: boolean }> {
  const s = stripe();
  if (!signature || !env.stripe.webhookSecret) throw new UserError(400, "Missing Stripe signature");
  let event: Stripe.Event;
  try { event = await s.webhooks.constructEventAsync(rawBody, signature, env.stripe.webhookSecret); }
  catch { throw new UserError(400, "Invalid Stripe signature"); }
  const db = await getDb();
  const [dup] = await db.select().from(schema.webhookEvents).where(eq(schema.webhookEvents.id, event.id));
  if (dup) return { received: true, type: event.type, duplicate: true };

  const applySubscription = async (sub: Stripe.Subscription) => {
    const userId = sub.metadata?.userId;
    const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    const [user] = userId
      ? await db.select().from(schema.users).where(eq(schema.users.id, userId))
      : await db.select().from(schema.users).where(eq(schema.users.stripeCustomerId, customerId));
    if (!user) return;
    const active = ["active", "trialing", "past_due"].includes(sub.status);
    const item = sub.items.data[0];
    const periodEnd = item?.current_period_end ? item.current_period_end * 1000 : null;
    await db.update(schema.users).set({
      plan: active ? "pro" : "free",
      planSource: active ? "stripe" : "none",
      stripeSubscriptionId: sub.id,
      stripeCustomerId: customerId,
      planRenewsAt: periodEnd,
      planCancelAt: sub.cancel_at ? sub.cancel_at * 1000 : sub.cancel_at_period_end && periodEnd ? periodEnd : null,
    }).where(eq(schema.users.id, user.id));
    await track(user.id, active ? "billing.subscribed" : "billing.ended", { status: sub.status });
  };

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object;
      if (session.mode === "subscription" && session.subscription) {
        const sub = await s.subscriptions.retrieve(typeof session.subscription === "string" ? session.subscription : session.subscription.id);
        if (!sub.metadata?.userId && session.client_reference_id) sub.metadata = { ...sub.metadata, userId: session.client_reference_id };
        await applySubscription(sub);
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = await s.subscriptions.retrieve(event.data.object.id);
      if (!sub.metadata?.userId && event.data.object.metadata?.userId) sub.metadata = { ...sub.metadata, userId: event.data.object.metadata.userId };
      await applySubscription(sub);
      break;
    }
    default:
      break;
  }
  await db.insert(schema.webhookEvents).values({ id: event.id, provider: "stripe", type: event.type, processedAt: Date.now() }).onConflictDoNothing();
  return { received: true, type: event.type };
}

/** Sandbox billing when Stripe keys are absent: instant upgrade/cancel so the product is fully usable. */
export async function sandboxSetPlan(user: User, action: "subscribe" | "cancel", interval: BillingInterval = "month") {
  const db = await getDb();
  if (action === "subscribe") {
    await db.update(schema.users).set({ plan: "pro", planSource: "sandbox", planRenewsAt: Date.now() + (interval === "year" ? 365 : 30) * 86400000, planCancelAt: null }).where(eq(schema.users.id, user.id));
    await track(user.id, "billing.subscribed", { mode: "sandbox", interval });
  } else {
    await db.update(schema.users).set({ plan: "free", planSource: "none", planRenewsAt: null, planCancelAt: null }).where(eq(schema.users.id, user.id));
    await track(user.id, "billing.ended", { mode: "sandbox" });
  }
}