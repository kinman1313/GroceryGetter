import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A throwaway SQLite file, set before any DB module loads.
const dir = mkdtempSync(join(tmpdir(), "gg-kroger-"));
process.env.DATABASE_URL = `file:${join(dir, "t.db")}`;
process.env.KROGER_CLIENT_ID = "test-id";
process.env.KROGER_CLIENT_SECRET = "test-secret";

afterAll(() => { vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true }); });

describe("Kroger cart handoff", () => {
  let ids: { user: string; household: string; list: string; milk: string; eggs: string; saffron: string; pantry: string };

  beforeAll(async () => {
    const { getDb, schema } = await import("@/db");
    const db = await getDb();
    const now = Date.now();
    ids = { user: "u1", household: "h1", list: "l1", milk: "i-milk", eggs: "i-eggs", saffron: "i-saffron", pantry: "i-salt" };
    await db.insert(schema.users).values({ id: ids.user, email: "t@example.com", passwordHash: "x", name: "T" });
    await db.insert(schema.households).values({ id: ids.household, name: "H", inviteCode: "INV1", ownerId: ids.user });
    await db.insert(schema.shoppingLists).values({ id: ids.list, householdId: ids.household, name: "This week", createdBy: ids.user });
    const item = (id: string, label: string, storeName = "Kroger") => ({ id, listId: ids.list, label, storeName, qty: 1 });
    await db.insert(schema.shoppingListItems).values([item(ids.milk, "Whole milk"), item(ids.eggs, "Large eggs"), item(ids.saffron, "Saffron threads"), item(ids.pantry, "Salt", "Pantry")]);
    await db.insert(schema.integrationTokens).values({ id: "t1", userId: ids.user, provider: "kroger", accessToken: "tok", expiresAt: now + 3600_000 });
  });

  it("checks off only what went into the cart and flags the rest", async () => {
    const puts: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/cart/add")) { puts.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 }); }
      const found = !decodeURIComponent(url).includes("Saffron");
      return Response.json({ data: found ? [{ upc: "0001", description: "x" }] : [] });
    }));
    const { krogerAddListToCart } = await import("@/lib/services/kroger");
    const r = await krogerAddListToCart(ids.user, ids.household, ids.list, null);
    expect(r.added.sort()).toEqual(["Large eggs", "Whole milk"]);
    expect(r.missed).toEqual(["Saffron threads"]);
    expect(puts).toHaveLength(1);

    const { getList } = await import("@/lib/services/lists");
    const { items } = await getList(ids.household, ids.list);
    const by = Object.fromEntries(items.map((i) => [i.id, i]));
    expect(by[ids.milk]).toMatchObject({ checked: true, checkedBy: ids.user, cartStatus: "kroger" });
    expect(by[ids.eggs]).toMatchObject({ checked: true, cartStatus: "kroger" });
    expect(by[ids.saffron]).toMatchObject({ checked: false, cartStatus: "kroger_missing" });
    expect(by[ids.pantry]).toMatchObject({ checked: false, cartStatus: null });
  });

  it("leaves the list alone when Kroger rejects the cart", async () => {
    const { getDb, schema } = await import("@/db");
    const db = await getDb();
    await db.update(schema.shoppingListItems).set({ checked: false, checkedBy: null, cartStatus: null });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("/cart/add") ? new Response("no", { status: 401 }) : Response.json({ data: [{ upc: "0001", description: "x" }] })));
    const { krogerAddListToCart } = await import("@/lib/services/kroger");
    await expect(krogerAddListToCart(ids.user, ids.household, ids.list, null)).rejects.toThrow(/cart add failed/);
    const { getList } = await import("@/lib/services/lists");
    const { items } = await getList(ids.household, ids.list);
    expect(items.every((i) => !i.checked && i.cartStatus === null)).toBe(true);
  });

  it("clears the Kroger tag when an item is toggled by hand", async () => {
    const { markCartResult, setItemChecked, getList } = await import("@/lib/services/lists");
    await markCartResult(ids.list, ids.user, [ids.milk], [ids.saffron]);
    await setItemChecked(ids.household, ids.user, ids.milk, false);
    await setItemChecked(ids.household, ids.user, ids.saffron, true);
    const { items } = await getList(ids.household, ids.list);
    const by = Object.fromEntries(items.map((i) => [i.id, i]));
    expect(by[ids.milk]).toMatchObject({ checked: false, cartStatus: null });
    expect(by[ids.saffron]).toMatchObject({ checked: true, cartStatus: null });
  });
});
