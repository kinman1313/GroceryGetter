import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A throwaway database and test-mode Stripe settings, set before the app modules read them.
const dir = mkdtempSync(path.join(tmpdir(), "gg-delete-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_PRICE_ID_PRO_MONTHLY = "price_dummy";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_secret";
process.env.STRIPE_PRICE_ID_PRO_YEARLY = "price_yearly_dummy";

const { getDb, schema } = await import("@/db");
const { signup, deleteAccount } = await import("@/lib/services/users");
const { stripe, cancelSubscriptionsForDeletion, createCheckout, yearlyAvailable, PRO_YEARLY_SAVINGS_DOLLARS } = await import("@/lib/services/billing");
const { track } = await import("@/lib/services/events");
const { eq } = await import("drizzle-orm");

/** What subscriptions.list returns: something to iterate with for await. */
const listing = (subs: { id: string; status: string }[]) => ({ async *[Symbol.asyncIterator]() { for (const s of subs) yield s; } });

afterEach(() => vi.restoreAllMocks());

describe("cancelSubscriptionsForDeletion", () => {
  it("cancels every live subscription and skips ended ones", async () => {
    vi.spyOn(stripe().subscriptions, "list").mockReturnValue(listing([
      { id: "sub_live", status: "active" }, { id: "sub_trial", status: "trialing" }, { id: "sub_late", status: "past_due" },
      { id: "sub_old", status: "canceled" }, { id: "sub_dead", status: "incomplete_expired" },
    ]) as never);
    const cancel = vi.spyOn(stripe().subscriptions, "cancel").mockResolvedValue({} as never);
    expect(await cancelSubscriptionsForDeletion({ stripeCustomerId: "cus_1" })).toBe(3);
    expect(cancel.mock.calls.map((c) => c[0])).toEqual(["sub_live", "sub_trial", "sub_late"]);
  });

  it("does nothing for a user who never had a Stripe customer", async () => {
    const list = vi.spyOn(stripe().subscriptions, "list");
    expect(await cancelSubscriptionsForDeletion({ stripeCustomerId: null })).toBe(0);
    expect(list).not.toHaveBeenCalled();
  });

  it("treats a customer already deleted in Stripe as nothing to cancel", async () => {
    vi.spyOn(stripe().subscriptions, "list").mockImplementation(() => { throw Object.assign(new Error("No such customer"), { code: "resource_missing" }); });
    expect(await cancelSubscriptionsForDeletion({ stripeCustomerId: "cus_gone" })).toBe(0);
  });

  it("refuses with a 502 when Stripe is unreachable, so the account isn't deleted while still billed", async () => {
    vi.spyOn(stripe().subscriptions, "list").mockReturnValue(listing([{ id: "sub_live", status: "active" }]) as never);
    vi.spyOn(stripe().subscriptions, "cancel").mockRejectedValue(new Error("connection reset"));
    await expect(cancelSubscriptionsForDeletion({ stripeCustomerId: "cus_1" })).rejects.toMatchObject({ status: 502 });
  });
});

describe("deleteAccount", () => {
  it("removes the user's usage events and cart-handoff history, and keeps everyone else's", async () => {
    const db = await getDb();
    const a = await signup({ email: "solo@example.com", password: "password123", name: "Solo" });
    const b = await signup({ email: "other@example.com", password: "password123", name: "Other" });
    await track(a.id, "plan.generated");
    await track(b.id, "plan.generated");
    await track(null, "cron.ingest");
    await db.insert(schema.affiliateClicks).values([
      { id: "ac_a", userId: a.id, provider: "instacart" },
      { id: "ac_b", userId: b.id, provider: "walmart" },
    ]);

    await deleteAccount(a.id);

    expect(await db.select().from(schema.users).where(eq(schema.users.id, a.id))).toHaveLength(0);
    expect(await db.select().from(schema.events).where(eq(schema.events.userId, a.id))).toHaveLength(0);
    expect(await db.select().from(schema.affiliateClicks).where(eq(schema.affiliateClicks.userId, a.id))).toHaveLength(0);
    // The last member's household goes with them.
    expect(await db.select().from(schema.households).where(eq(schema.households.id, a.householdId!))).toHaveLength(0);
    // Other people's data, and events with no user, stay.
    expect((await db.select().from(schema.events).where(eq(schema.events.userId, b.id))).length).toBeGreaterThan(0);
    expect(await db.select().from(schema.affiliateClicks).where(eq(schema.affiliateClicks.userId, b.id))).toHaveLength(1);
    expect((await db.select().from(schema.events).where(eq(schema.events.name, "cron.ingest")))).toHaveLength(1);
  });

  it("leaves a shared household with the remaining member, who becomes owner", async () => {
    const db = await getDb();
    const owner = await signup({ email: "owner@example.com", password: "password123", name: "Owner" });
    const [h] = await db.select().from(schema.households).where(eq(schema.households.id, owner.householdId!));
    const partner = await signup({ email: "partner@example.com", password: "password123", name: "Partner", inviteCode: h.inviteCode });
    expect(partner.householdId).toBe(h.id);

    await deleteAccount(owner.id);

    const [after] = await db.select().from(schema.households).where(eq(schema.households.id, h.id));
    expect(after.ownerId).toBe(partner.id);
    const members = await db.select().from(schema.householdMembers).where(eq(schema.householdMembers.householdId, h.id));
    expect(members).toEqual([expect.objectContaining({ userId: partner.id, role: "owner" })]);
  });
});

describe("checkout by billing interval", () => {
  const mockStripe = () => {
    vi.spyOn(stripe().customers, "create").mockResolvedValue({ id: "cus_checkout" } as never);
    return vi.spyOn(stripe().checkout.sessions, "create").mockResolvedValue({ url: "https://checkout.stripe.test/s" } as never);
  };

  it("uses the monthly price by default and the yearly price when asked", async () => {
    const u = await signup({ email: "buyer@example.com", password: "password123", name: "Buyer" });
    const create = mockStripe();
    await createCheckout(u);
    const [u2] = await (await getDb()).select().from(schema.users).where(eq(schema.users.id, u.id));
    await createCheckout(u2, "year");
    expect(create.mock.calls.map((c) => c[0]!.line_items![0].price)).toEqual(["price_dummy", "price_yearly_dummy"]);
    // The yearly checkout keeps the trial days left too.
    expect(create.mock.calls[1][0]!.subscription_data?.trial_end).toBe(Math.floor(u.trialEndsAt! / 1000));
  });

  it("refuses yearly when no yearly price is configured", async () => {
    const u = await signup({ email: "noyearly@example.com", password: "password123", name: "No Yearly" });
    const saved = process.env.STRIPE_PRICE_ID_PRO_YEARLY;
    delete process.env.STRIPE_PRICE_ID_PRO_YEARLY;
    try {
      expect(yearlyAvailable()).toBe(false);
      const create = mockStripe();
      await expect(createCheckout(u, "year")).rejects.toMatchObject({ status: 400 });
      expect(create).not.toHaveBeenCalled();
    } finally { process.env.STRIPE_PRICE_ID_PRO_YEARLY = saved; }
    expect(yearlyAvailable()).toBe(true);
  });

  it("advertises the saving honestly: $60 a year monthly vs $49.99", () => {
    expect(PRO_YEARLY_SAVINGS_DOLLARS).toBe(10);
  });
});
