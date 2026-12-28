import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { ShoppingListItem, Store } from "@/db/schema";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { chainBySlug } from "@/lib/ingest/chains";
import { fetchJson } from "@/lib/http";
import { track } from "./events";
import { getList } from "./lists";

export type CartProvider = "instacart" | "walmart" | "kroger";

/**
 * Planning rates for the admin console's "est. commission", applied only to handoffs that can actually be
 * attributed. Neither program publishes grocery rates; these are the figures reported for Dec 2026:
 * Instacart about 5% of the order (7-day window), Walmart 0-1% on food (3-day window). Kroger's cart API pays
 * nothing. Replace with the rates in the Impact dashboard once approved.
 */
export const COMMISSION_RATE: Record<CartProvider, number> = { instacart: 0.05, walmart: 0.01, kroger: 0 };

export type Handoff = { provider: CartProvider; url: string; items: number; estimatedBasketCents: number; note: string; mode: "api" | "link"; attributed: boolean };

type ItemLike = Pick<ShoppingListItem, "label" | "qty" | "unitLabel" | "checked" | "storeName">;

function openItems<T extends ItemLike>(items: T[]) {
  return items.filter((i) => !i.checked && i.storeName !== "Pantry" && i.qty > 0);
}

/** Our package sizes ("16 oz pkg", "1 lb", "64 fl oz") in units the Instacart Developer Platform accepts. */
const IDP_UNITS: Record<string, string> = { oz: "ounce", lb: "pound", "fl oz": "fl oz ounce", floz: "fl oz ounce", g: "gram", kg: "kilogram", ml: "milliliter", l: "liter", gal: "gallon" };

export type InstacartLineItem = { name: string; display_text?: string; line_item_measurements: { quantity: number; unit: string }[] };

/**
 * One Instacart line item per open list row. `quantity`/`unit` on the line item are deprecated (Mar 2026), so we
 * send line_item_measurements: the package count, plus the total size when we know it, and Instacart picks
 * whichever matches its catalog best. Store-specific notes (BOGO, loyalty card) stay out of display_text
 * because Instacart prices differ from the flyer.
 */
export function instacartLineItems(items: ItemLike[]): InstacartLineItem[] {
  return openItems(items).slice(0, 100).map((i) => {
    const qty = Math.max(1, Math.round(i.qty));
    const measurements = [{ quantity: qty, unit: "package" }];
    const m = /^\s*(\d+(?:\.\d+)?)\s*(fl oz|floz|oz|lb|kg|g|ml|l|gal)\b/i.exec(i.unitLabel ?? "");
    if (m) {
      const unit = IDP_UNITS[m[2].toLowerCase()];
      const total = Math.round(parseFloat(m[1]) * qty * 100) / 100;
      if (unit && total > 0) measurements.push({ quantity: total, unit });
    } else if (/^\s*(ea|each)\b/i.test(i.unitLabel ?? "")) measurements[0] = { quantity: qty, unit: "each" };
    const size = i.unitLabel && !/^(ea|each|pantry)$/i.test(i.unitLabel.trim()) ? ` (${i.unitLabel})` : "";
    return { name: i.label.slice(0, 80), display_text: `${i.label}${size}`.slice(0, 120), line_item_measurements: measurements };
  });
}

/**
 * Instacart Developer Platform shopping list page. Instacart adds the Impact tracking parameters to the returned
 * URL itself once our production key is approved and the affiliate account is linked; we must not add any.
 * Without a key we fall back to a plain storefront search, which opens Instacart but earns nothing.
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
        title: `GroceryGetter · ${list.name}`.slice(0, 100),
        link_type: "shopping_list",
        expires_in: 30,
        line_items: instacartLineItems(items),
        landing_page_configuration: { partner_linkback_url: `${env.appUrl}/app/list` },
      };
      const res = await fetchJson<{ products_link_url: string }>(`${env.instacart.host}/idp/v1/products/products_link`, { method: "POST", headers: { authorization: `Bearer ${env.instacart.apiKey}`, "content-type": "application/json" }, body: JSON.stringify(body), timeoutMs: 15000 });
      if (!res.products_link_url) throw new Error("no products_link_url in response");
      url = res.products_link_url;
      mode = "api";
      note = "Your whole list is loaded in Instacart. Pick a store there to see its prices.";
    } catch (e) {
      console.warn(`[instacart] products_link failed on ${env.instacart.environment}, using search link:`, (e as Error).message);
      url = fallbackInstacart(open, retailerSlug);
    }
  } else url = fallbackInstacart(open, retailerSlug);
  const attributed = mode === "api" && env.instacart.environment === "production" && env.instacart.affiliateActive;
  await logClick(userId, listId, "instacart", basket, attributed);
  return { provider: "instacart", url, items: open.length, estimatedBasketCents: basket, note, mode, attributed };
}

function fallbackInstacart(open: ItemLike[], retailerSlug?: string | null) {
  const q = open.slice(0, 12).map((i) => i.label.split(",")[0]).join(", ");
  return retailerSlug ? `https://www.instacart.com/store/${retailerSlug}/s?k=${encodeURIComponent(q)}` : `https://www.instacart.com/store/s?k=${encodeURIComponent(q)}`;
}

/** Walmart's Impact campaign ID and the generic text-link ad ID used when only the publisher ID is configured. */
const WALMART_IMPACT_CAMPAIGN = "9383";
const WALMART_DEFAULT_AD = "568844";

/**
 * Wraps a walmart.com URL in the Impact tracking link. `subId1` carries our click id so Impact's reports can be
 * matched to affiliate_clicks rows. Returns the bare URL when no affiliate account is configured.
 */
export function walmartTrackedUrl(target: string, cfg: { affiliateId: string; trackingUrl: string }, clickId?: string): string {
  let base: URL;
  if (cfg.trackingUrl) {
    try { base = new URL(cfg.trackingUrl); } catch { return target; }
    if (!/(^|\.)walmart\.com$/i.test(base.hostname)) return target;
  } else if (/^\d+$/.test(cfg.affiliateId)) base = new URL(`https://goto.walmart.com/c/${cfg.affiliateId}/${WALMART_DEFAULT_AD}/${WALMART_IMPACT_CAMPAIGN}`);
  else return target;
  if (!base.searchParams.has("veh")) base.searchParams.set("veh", "aff");
  if (clickId) base.searchParams.set("subId1", clickId);
  base.searchParams.set("u", target);
  return base.toString();
}

/**
 * Walmart's affiliate add-to-cart link: every item ID with its quantity, added to the shopper's walmart.com cart in
 * one tap. Quantities are whole packages; a line bought by the pound counts as one package (Walmart sells those
 * by the tray). Walmart caps how many items one link can carry, so very long lists keep their first 50.
 */
export function walmartCartUrl(lines: { itemId: string; qty: number; unitLabel?: string | null }[]): string | null {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const l of lines) {
    if (!/^\d+$/.test(l.itemId) || seen.has(l.itemId)) continue;
    seen.add(l.itemId);
    const qty = /^\s*lb\b/i.test(l.unitLabel ?? "") ? 1 : Math.max(1, Math.min(12, Math.round(l.qty)));
    parts.push(`${l.itemId}|${qty}`);
    if (parts.length >= 50) break;
  }
  return parts.length ? `https://affil.walmart.com/cart/addToCart?items=${parts.join(",")}` : null;
}

/**
 * Walmart handoff. Lines priced from Walmart's own products (the Walmart affiliate API) carry Walmart item IDs, so
 * those go straight into the shopper's Walmart cart. Anything else on the list opens as a walmart.com search.
 * Either link is wrapped in the Impact tracking link when the affiliate account is configured.
 */
export async function walmartHandoff(userId: string, householdId: string, listId: string): Promise<Handoff> {
  const { items } = await getList(householdId, listId);
  const open = openItems(items);
  const basket = open.reduce((s, i) => s + i.estPriceCents, 0);
  const itemIds = await walmartItemIds(open.map((i) => i.dealId).filter((id): id is string => Boolean(id)));
  const inCart = open.filter((i) => i.dealId && itemIds.has(i.dealId));
  const rest = open.filter((i) => !(i.dealId && itemIds.has(i.dealId)));
  const cartUrl = walmartCartUrl(inCart.map((i) => ({ itemId: itemIds.get(i.dealId!)!, qty: i.qty, unitLabel: i.unitLabel })));
  let target: string;
  let note: string;
  if (cartUrl) {
    target = cartUrl;
    note = rest.length
      ? `Adds ${inCart.length} item${inCart.length === 1 ? "" : "s"} to your Walmart cart. Search Walmart for the other ${rest.length} yourself. The price on Walmart.com is the one you pay.`
      : `Adds your ${inCart.length} item${inCart.length === 1 ? "" : "s"} to your Walmart cart. The price on Walmart.com is the one you pay.`;
  } else {
    const q = open.slice(0, 10).map((i) => i.label.split(",")[0]).join(" ");
    target = `https://www.walmart.com/search?q=${encodeURIComponent(q)}`;
    note = "Opens Walmart search with your list so you can add items to your cart.";
  }
  const attributed = env.walmart.enabled;
  const clickId = await logClick(userId, listId, "walmart", basket, attributed);
  const url = attributed ? walmartTrackedUrl(target, env.walmart, clickId) : target;
  return { provider: "walmart", url, items: open.length, estimatedBasketCents: basket, note, mode: "link", attributed };
}

/** Walmart item IDs for the list's Walmart-priced lines, by deal id (a Walmart deal's external ID is its item ID). */
async function walmartItemIds(dealIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!dealIds.length) return out;
  const db = await getDb();
  const rows = await db.select({ id: schema.deals.id, externalId: schema.deals.externalId }).from(schema.deals)
    .where(and(inArray(schema.deals.id, [...new Set(dealIds)].slice(0, 500)), eq(schema.deals.source, "walmart")));
  for (const r of rows) out.set(r.id, r.externalId);
  return out;
}

/** Retailer storefront for a given store (Instacart retailer slug lookup). */
export function instacartSlugForStore(store: Store | undefined | null): string | null {
  if (!store) return null;
  return chainBySlug(store.chainSlug)?.instacartSlug ?? null;
}

/** Records a handoff. Commission is estimated only when the click can actually be attributed to us. */
export async function logClick(userId: string, listId: string | null, provider: CartProvider, basketCents: number, attributed = false) {
  const db = await getDb();
  const id = newId();
  await db.insert(schema.affiliateClicks).values({ id, userId, listId, provider, estimatedBasketCents: basketCents, estimatedCommissionCents: attributed ? Math.round(basketCents * COMMISSION_RATE[provider]) : 0 });
  await track(userId, "cart.handoff", { provider, basketCents, attributed });
  return id;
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
