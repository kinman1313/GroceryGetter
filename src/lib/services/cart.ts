import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { ShoppingListItem, Store } from "@/db/schema";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { chainBySlug } from "@/lib/ingest/chains";
import { fetchJson } from "@/lib/http";
import { track } from "./events";
import { getList } from "./lists";

export type CartProvider = "instacart" | "walmart" | "kroger";
export const COMMISSION_RATE: Record<CartProvider, number> = { instacart: 0.03, walmart: 0.02, kroger: 0.02 };

export type Handoff = { provider: CartProvider; url: string; items: number; estimatedBasketCents: number; note: string; mode: "api" | "link" };

function openItems(items: ShoppingListItem[]) {
  return items.filter((i) => !i.checked && i.storeName !== "Pantry" && i.qty > 0);
}

/**
 * Instacart Developer Platform "products link": builds a prefilled shopping list page. With no API
 * key we fall back to the public storefront search, which still carries our affiliate tag.
 */
export async function instacartHandoff(userId: string, householdId: string, listId: string, retailerSlug?: string | null): Promise<Handoff> {
  const { list, items } = await getList(householdId, listId);
  const open = openItems(items);
  const basket = open.reduce((s, i) => s + i.estPriceCents, 0);
  let url: string;
  let mode: Handoff["mode"] = "link";
  let note = "Opens Instacart with your items searched for you.";
  if (env.instacart.apiKey && open.length) {
    try {
      const body = {
        title: `GroceryGetter · ${list.name}`,
        link_type: "shopping_list",
        line_items: open.slice(0, 100).map((i) => ({ name: i.label.slice(0, 80), quantity: Math.max(1, Math.round(i.qty)), unit: i.unitLabel === "lb" ? "lb" : "each", display_text: i.detail?.slice(0, 120) })),
        landing_page_configuration: { partner_linkback_url: `${env.appUrl}/app/list`, enable_pantry_items: true },
      };
      const host = env.instacart.apiKey.startsWith("keys.") ? "https://connect.instacart.com" : "https://connect.dev.instacart.tools";
      const res = await fetchJson<{ products_link_url: string }>(`${host}/idp/v1/products/products_link`, { method: "POST", headers: { authorization: `Bearer ${env.instacart.apiKey}`, "content-type": "application/json" }, body: JSON.stringify(body), timeoutMs: 15000 });
      url = res.products_link_url;
      mode = "api";
      note = "Your whole list is pre-loaded in Instacart; pick your store at checkout.";
    } catch (e) {
      console.warn("[instacart] products_link failed, using fallback link:", (e as Error).message);
      url = fallbackInstacart(open, retailerSlug);
    }
  } else url = fallbackInstacart(open, retailerSlug);
  if (env.instacart.affiliateId) url += (url.includes("?") ? "&" : "?") + `utm_source=grocerygetter&utm_medium=affiliate&aff_id=${encodeURIComponent(env.instacart.affiliateId)}`;
  await logClick(userId, listId, "instacart", basket);
  return { provider: "instacart", url, items: open.length, estimatedBasketCents: basket, note, mode };
}

function fallbackInstacart(open: ShoppingListItem[], retailerSlug?: string | null) {
  const q = open.slice(0, 12).map((i) => i.label.split(",")[0]).join(", ");
  return retailerSlug ? `https://www.instacart.com/store/${retailerSlug}/s?k=${encodeURIComponent(q)}` : `https://www.instacart.com/store/s?k=${encodeURIComponent(q)}`;
}

export async function walmartHandoff(userId: string, householdId: string, listId: string): Promise<Handoff> {
  const { items } = await getList(householdId, listId);
  const open = openItems(items);
  const basket = open.reduce((s, i) => s + i.estPriceCents, 0);
  const q = open.slice(0, 10).map((i) => i.label.split(",")[0]).join(" ");
  let url = `https://www.walmart.com/search?q=${encodeURIComponent(q)}`;
  if (env.walmart.affiliateId) url = `https://goto.walmart.com/c/${encodeURIComponent(env.walmart.affiliateId)}/568844/9383?veh=aff&sourceid=imp_000011112222333344&u=${encodeURIComponent(url)}`;
  await logClick(userId, listId, "walmart", basket);
  return { provider: "walmart", url, items: open.length, estimatedBasketCents: basket, note: "Opens Walmart search with your list; add items to your Walmart+ cart.", mode: "link" };
}

/** Retailer storefront for a given store (Instacart retailer slug lookup). */
export function instacartSlugForStore(store: Store | undefined | null): string | null {
  if (!store) return null;
  return chainBySlug(store.chainSlug)?.instacartSlug ?? null;
}

export async function logClick(userId: string, listId: string | null, provider: CartProvider, basketCents: number) {
  const db = await getDb();
  await db.insert(schema.affiliateClicks).values({ id: newId(), userId, listId, provider, estimatedBasketCents: basketCents, estimatedCommissionCents: Math.round(basketCents * COMMISSION_RATE[provider]) });
  await track(userId, "cart.handoff", { provider, basketCents });
}

export async function affiliateSummary() {
  const db = await getDb();
  const rows = await db.select().from(schema.affiliateClicks);
  const byProvider: Record<string, { clicks: number; basketCents: number; commissionCents: number }> = {};
  for (const r of rows) {
    const p = (byProvider[r.provider] ??= { clicks: 0, basketCents: 0, commissionCents: 0 });
    p.clicks++; p.basketCents += r.estimatedBasketCents; p.commissionCents += r.estimatedCommissionCents;
  }
  return byProvider;
}

export async function userTokens(userId: string, provider: string) {
  const db = await getDb();
  const [t] = await db.select().from(schema.integrationTokens).where(eq(schema.integrationTokens.userId, userId));
  return t && t.provider === provider ? t : null;
}
