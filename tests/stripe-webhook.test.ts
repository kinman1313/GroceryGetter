import { describe, it, expect, vi, beforeAll } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A throwaway database and test-mode Stripe settings, set before the app modules read them.
const dir = mkdtempSync(path.join(tmpdir(), "gg-webhook-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_PRICE_ID_PRO_MONTHLY = "price_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";

const { getDb, schema } = await import("@/db");
const { stripe, handleStripeEvent } = await import("@/lib/services/billing");
const { eq } = await import("drizzle-orm");

const userId = "u_webhook";
const now = Math.floor(Date.now() / 1000);
const sub = (status: string) => ({ id: "sub_1", object: "subscription", status, customer: "cus_1", metadata: { userId }, cancel_at: null, cancel_at_period_end: false, items: { data: [{ current_period_end: now + 30 * 86400 }] } });
const signed = (id: string, type: string, object: unknown) => {
  const payload = JSON.stringify({ id, object: "event", type, data: { object } });
  return { payload, header: stripe().webhooks.generateTestHeaderString({ payload, secret: "whsec_test_secret" }) };
};
const userRow = async () => (await (await getDb()).select().from(schema.users).where(eq(schema.users.id, userId)))[0];

beforeAll(async () => {
  const db = await getDb();
  await db.insert(schema.households).values({ id: "h_webhook", name: "Test", inviteCode: "WEBHOOK1", ownerId: userId });
  await db.insert(schema.users).values({ id: userId, email: "webhook@example.com", passwordHash: "x", name: "Web Hook", householdId: "h_webhook" });
}, 60000);

describe("Stripe webhook", () => {
  it("rejects a bad signature with a 400", async () => {
    const { payload } = signed("evt_bad", "customer.subscription.updated", sub("active"));
    await expect(handleStripeEvent(payload, "t=1,v1=nope")).rejects.toMatchObject({ status: 400 });
  });

  it("retries an event that failed, instead of dropping it as a duplicate", async () => {
    const retrieve = vi.spyOn(stripe().subscriptions, "retrieve");
    const ev = signed("evt_retry", "customer.subscription.updated", sub("active"));
    retrieve.mockRejectedValueOnce(new Error("Stripe API hiccup"));
    await expect(handleStripeEvent(ev.payload, ev.header)).rejects.toThrow("hiccup");
    expect((await userRow()).plan).toBe("free");
    retrieve.mockResolvedValueOnce(sub("active") as never);
    await expect(handleStripeEvent(ev.payload, ev.header)).resolves.toMatchObject({ received: true });
    expect(await userRow()).toMatchObject({ plan: "pro", planSource: "stripe", stripeSubscriptionId: "sub_1" });
    // Now that it went through, a third delivery is a duplicate.
    await expect(handleStripeEvent(ev.payload, ev.header)).resolves.toMatchObject({ duplicate: true });
  });

  it("applies the subscription as Stripe has it now, so a late, stale event can't re-grant Pro", async () => {
    const retrieve = vi.spyOn(stripe().subscriptions, "retrieve");
    const cancelled = signed("evt_cancel", "customer.subscription.deleted", sub("canceled"));
    retrieve.mockResolvedValueOnce(sub("canceled") as never);
    await handleStripeEvent(cancelled.payload, cancelled.header);
    expect((await userRow()).plan).toBe("free");
    // An older "active" update arrives after the cancellation; Stripe says it is cancelled.
    const stale = signed("evt_stale", "customer.subscription.updated", sub("active"));
    retrieve.mockResolvedValueOnce(sub("canceled") as never);
    await handleStripeEvent(stale.payload, stale.header);
    expect((await userRow()).plan).toBe("free");
  });

  it("counts a subscription still in its free trial as Pro", async () => {
    const retrieve = vi.spyOn(stripe().subscriptions, "retrieve");
    const ev = signed("evt_trialing", "customer.subscription.created", sub("trialing"));
    retrieve.mockResolvedValueOnce(sub("trialing") as never);
    await handleStripeEvent(ev.payload, ev.header);
    expect((await userRow()).plan).toBe("pro");
  });
});
