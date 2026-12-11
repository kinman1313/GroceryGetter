import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Deleting an account must stop its Stripe subscription, or the card keeps being charged.
const dir = mkdtempSync(path.join(tmpdir(), "gg-delete-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
process.env.STRIPE_SECRET_KEY = "sk_test_dummy";
process.env.STRIPE_PRICE_ID_PRO_MONTHLY = "price_dummy";

const { getDb, schema } = await import("@/db");
const { stripe, cancelSubscriptionForDeletedAccount } = await import("@/lib/services/billing");
const { deleteAccount } = await import("@/lib/services/users");
const { eq } = await import("drizzle-orm");

const addUser = async (id: string, sub: string | null) => {
  const db = await getDb();
  await db.insert(schema.households).values({ id: `h_${id}`, name: "Test", inviteCode: id.slice(-8).toUpperCase().padEnd(8, "X"), ownerId: id });
  await db.insert(schema.users).values({ id, email: `${id}@example.com`, passwordHash: "x", name: id, householdId: `h_${id}`, plan: sub ? "pro" : "free", stripeSubscriptionId: sub, stripeCustomerId: sub ? "cus_1" : null });
};
const exists = async (id: string) => (await (await getDb()).select().from(schema.users).where(eq(schema.users.id, id))).length === 1;

beforeAll(async () => { await getDb(); }, 60000);
afterEach(() => vi.restoreAllMocks());

describe("account deletion with a Stripe subscription", () => {
  it("cancels an active subscription, then deletes the account", async () => {
    await addUser("u_del_active", "sub_active");
    vi.spyOn(stripe().subscriptions, "retrieve").mockResolvedValueOnce({ id: "sub_active", status: "active" } as never);
    const cancel = vi.spyOn(stripe().subscriptions, "cancel").mockResolvedValueOnce({ id: "sub_active", status: "canceled" } as never);
    await deleteAccount("u_del_active");
    expect(cancel).toHaveBeenCalledWith("sub_active");
    expect(await exists("u_del_active")).toBe(false);
  });

  it("does not cancel twice when Stripe already ended it", async () => {
    vi.spyOn(stripe().subscriptions, "retrieve").mockResolvedValueOnce({ id: "sub_x", status: "canceled" } as never);
    const cancel = vi.spyOn(stripe().subscriptions, "cancel");
    await expect(cancelSubscriptionForDeletedAccount({ stripeSubscriptionId: "sub_x" })).resolves.toBe("already_ended");
    expect(cancel).not.toHaveBeenCalled();
  });

  it("treats a subscription Stripe doesn't know as ended", async () => {
    vi.spyOn(stripe().subscriptions, "retrieve").mockRejectedValueOnce(Object.assign(new Error("No such subscription"), { code: "resource_missing" }));
    await expect(cancelSubscriptionForDeletedAccount({ stripeSubscriptionId: "sub_gone" })).resolves.toBe("already_ended");
  });

  it("keeps the account when Stripe can't be reached, so nobody is billed for a deleted account", async () => {
    await addUser("u_del_down", "sub_down");
    vi.spyOn(stripe().subscriptions, "retrieve").mockRejectedValueOnce(new Error("network down"));
    await expect(deleteAccount("u_del_down")).rejects.toMatchObject({ status: 502 });
    expect(await exists("u_del_down")).toBe(true);
  });

  it("skips Stripe entirely for accounts without a subscription", async () => {
    await addUser("u_del_free", null);
    const retrieve = vi.spyOn(stripe().subscriptions, "retrieve");
    await deleteAccount("u_del_free");
    expect(retrieve).not.toHaveBeenCalled();
    expect(await exists("u_del_free")).toBe(false);
  });
});
