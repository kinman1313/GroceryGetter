import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { env } from "@/lib/env";
import { newId } from "@/lib/ids";
import { fetchJson } from "@/lib/http";
import { getList, markCartResult } from "./lists";
import { logClick } from "./cart";
import { UserError } from "./users";

/** Kroger customer OAuth (cart.basic:write) → add the open list items to the shopper's Kroger cart. */
const API = "https://api.kroger.com/v1";
// Only what cart handoff uses. profile.compact needs the Identity API enabled on the Kroger app and is never read.
const SCOPES = "cart.basic:write product.compact";

export function krogerAuthorizeUrl(state: string) {
  if (!env.kroger.enabled) throw new UserError(503, "Kroger integration is not configured");
  const p = new URLSearchParams({ scope: SCOPES, response_type: "code", client_id: env.kroger.clientId, redirect_uri: `${env.appUrl}/api/integrations/kroger/callback`, state });
  return `${API}/connect/oauth2/authorize?${p}`;
}

async function tokenRequest(body: URLSearchParams) {
  const basic = Buffer.from(`${env.kroger.clientId}:${env.kroger.clientSecret}`).toString("base64");
  const res = await fetch(`${API}/connect/oauth2/token`, { method: "POST", headers: { authorization: `Basic ${basic}`, "content-type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new UserError(502, `Kroger token exchange failed (${res.status})`);
  return (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; scope?: string };
}

export async function krogerExchangeCode(userId: string, code: string) {
  const t = await tokenRequest(new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: `${env.appUrl}/api/integrations/kroger/callback` }));
  const db = await getDb();
  const row = { userId, provider: "kroger", accessToken: t.access_token, refreshToken: t.refresh_token ?? null, expiresAt: Date.now() + t.expires_in * 1000, scope: t.scope ?? SCOPES };
  const [existing] = await db.select().from(schema.integrationTokens).where(and(eq(schema.integrationTokens.userId, userId), eq(schema.integrationTokens.provider, "kroger")));
  if (existing) await db.update(schema.integrationTokens).set(row).where(eq(schema.integrationTokens.id, existing.id));
  else await db.insert(schema.integrationTokens).values({ id: newId(), ...row });
}

async function userAccessToken(userId: string): Promise<string | null> {
  const db = await getDb();
  const [t] = await db.select().from(schema.integrationTokens).where(and(eq(schema.integrationTokens.userId, userId), eq(schema.integrationTokens.provider, "kroger")));
  if (!t) return null;
  if (t.expiresAt > Date.now() + 60000) return t.accessToken;
  if (!t.refreshToken) return null;
  const r = await tokenRequest(new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.refreshToken }));
  await db.update(schema.integrationTokens).set({ accessToken: r.access_token, refreshToken: r.refresh_token ?? t.refreshToken, expiresAt: Date.now() + r.expires_in * 1000 }).where(eq(schema.integrationTokens.id, t.id));
  return r.access_token;
}

export async function krogerConnected(userId: string) {
  return Boolean(await userAccessToken(userId).catch(() => null));
}

export async function krogerDisconnect(userId: string) {
  const db = await getDb();
  await db.delete(schema.integrationTokens).where(and(eq(schema.integrationTokens.userId, userId), eq(schema.integrationTokens.provider, "kroger")));
}

/** Resolve each open item to a UPC at the chosen Kroger location and push to the cart. */
export async function krogerAddListToCart(userId: string, householdId: string, listId: string, locationId: string | null) {
  const token = await userAccessToken(userId);
  if (!token) throw new UserError(401, "Connect your Kroger account first");
  const { items } = await getList(householdId, listId);
  const open = items.filter((i) => !i.checked && i.storeName !== "Pantry");
  const added: { id: string; label: string }[] = []; const missed: { id: string; label: string }[] = [];
  const upcs: { upc: string; quantity: number }[] = [];
  for (const i of open) {
    try {
      const term = i.label.split(",")[0].slice(0, 60);
      const url = `${API}/products?filter.term=${encodeURIComponent(term)}&filter.limit=3${locationId ? `&filter.locationId=${locationId}` : ""}`;
      const res = await fetchJson<{ data: { upc: string; description: string }[] }>(url, { headers: { authorization: `Bearer ${token}` }, timeoutMs: 12000 });
      const p = res.data?.[0];
      if (!p) { missed.push({ id: i.id, label: i.label }); continue; }
      upcs.push({ upc: p.upc, quantity: Math.max(1, Math.round(i.qty)) });
      added.push({ id: i.id, label: i.label });
    } catch { missed.push({ id: i.id, label: i.label }); }
  }
  if (upcs.length) {
    const res = await fetch(`${API}/cart/add`, { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ items: upcs }), signal: AbortSignal.timeout(20000) });
    if (!res.ok && res.status !== 204) throw new UserError(502, `Kroger cart add failed (${res.status})`);
  }
  // Only now that Kroger accepted the cart: check off what went in, flag what it didn't have.
  await markCartResult(listId, userId, added.map((a) => a.id), missed.map((m) => m.id));
  const basket = open.reduce((s, i) => s + i.estPriceCents, 0);
  await logClick(userId, listId, "kroger", basket);
  return { added: added.map((a) => a.label), missed: missed.map((m) => m.label), cartUrl: "https://www.kroger.com/cart" };
}
