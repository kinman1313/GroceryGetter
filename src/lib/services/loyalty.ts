import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { newId } from "@/lib/ids";
import { encryptField, decryptField } from "@/lib/crypto";
import { chainBySlug } from "@/lib/ingest/chains";
import { couponPageFor, normalizeCardNumber, programFor } from "@/lib/loyalty";
import { UserError } from "./users";
import { track } from "./events";

const PURPOSE = "loyalty-card";
export const MAX_CARDS = 40;

export type LoyaltyCardView = { id: string; chainSlug: string; chainName: string; program: string; last4: string; couponUrl: string | null; updatedAt: number };

export async function listCards(householdId: string): Promise<LoyaltyCardView[]> {
  const db = await getDb();
  const rows = await db.select().from(schema.loyaltyCards).where(eq(schema.loyaltyCards.householdId, householdId)).orderBy(asc(schema.loyaltyCards.createdAt));
  return rows.map((r) => ({ id: r.id, chainSlug: r.chainSlug, chainName: chainBySlug(r.chainSlug)?.name ?? r.chainSlug, program: programFor(r.chainSlug), last4: r.last4, couponUrl: couponPageFor(r.chainSlug), updatedAt: r.updatedAt }));
}

/** One card per store chain per household; saving again replaces the number. */
export async function saveCard(householdId: string, userId: string, chainSlug: string, rawNumber: string): Promise<LoyaltyCardView> {
  const chain = chainBySlug(chainSlug);
  if (!chain) throw new UserError(400, "Pick a store from the list.");
  const number = normalizeCardNumber(rawNumber);
  if (!number) throw new UserError(400, "Enter the card number (or the phone number on the account), 4 to 40 letters or digits.");
  const db = await getDb();
  const existing = await db.select({ id: schema.loyaltyCards.id, chainSlug: schema.loyaltyCards.chainSlug }).from(schema.loyaltyCards).where(eq(schema.loyaltyCards.householdId, householdId));
  if (existing.length >= MAX_CARDS && !existing.some((e) => e.chainSlug === chainSlug)) throw new UserError(400, `You can save up to ${MAX_CARDS} cards.`);
  const now = Date.now();
  const values = { numberEnc: encryptField(number, PURPOSE), last4: number.slice(-4), addedBy: userId, updatedAt: now };
  await db.insert(schema.loyaltyCards).values({ id: newId(), householdId, chainSlug, ...values })
    .onConflictDoUpdate({ target: [schema.loyaltyCards.householdId, schema.loyaltyCards.chainSlug], set: values });
  await track(userId, "loyalty.saved", { chain: chainSlug });
  const card = (await listCards(householdId)).find((c) => c.chainSlug === chainSlug);
  if (!card) throw new UserError(500, "Could not save the card.");
  return card;
}

export async function deleteCard(householdId: string, id: string) {
  const db = await getDb();
  const res = await db.delete(schema.loyaltyCards).where(and(eq(schema.loyaltyCards.id, id), eq(schema.loyaltyCards.householdId, householdId))).returning({ id: schema.loyaltyCards.id });
  if (!res.length) throw new UserError(404, "Card not found");
}

/** The full number, for showing the barcode at the register. */
export async function revealCard(householdId: string, id: string): Promise<{ number: string; chainName: string; program: string }> {
  const db = await getDb();
  const [row] = await db.select().from(schema.loyaltyCards).where(and(eq(schema.loyaltyCards.id, id), eq(schema.loyaltyCards.householdId, householdId))).limit(1);
  if (!row) throw new UserError(404, "Card not found");
  const number = decryptField(row.numberEnc, PURPOSE);
  if (!number) throw new UserError(409, "This card can't be read any more. Delete it and add it again.");
  return { number, chainName: chainBySlug(row.chainSlug)?.name ?? row.chainSlug, program: programFor(row.chainSlug) };
}

export type StoreCardHint = {
  storeName: string; chainSlug: string; chainName: string; program: string | null;
  card: { id: string; last4: string } | null; couponUrl: string | null;
  /** Items still to buy at this store whose sale price needs the loyalty card / a clipped digital coupon. */
  needsCard: string[]; needsCoupon: string[];
};

/** Per-store checkout prep for a shopping list: which card to show and which coupons to clip first. */
export async function storeCardHints(householdId: string, items: { storeId: string | null; storeName: string | null; dealId: string | null; checked: boolean; label: string }[]): Promise<StoreCardHint[]> {
  const storeIds = [...new Set(items.map((i) => i.storeId).filter((x): x is string => Boolean(x)))];
  if (!storeIds.length) return [];
  const db = await getDb();
  const dealIds = [...new Set(items.filter((i) => !i.checked && i.dealId).map((i) => i.dealId as string))];
  const [storeRows, dealRows, cards] = await Promise.all([
    db.select({ id: schema.stores.id, name: schema.stores.name, chainSlug: schema.stores.chainSlug }).from(schema.stores).where(inArray(schema.stores.id, storeIds)),
    dealIds.length ? db.select({ id: schema.deals.id, conditions: schema.deals.conditions }).from(schema.deals).where(inArray(schema.deals.id, dealIds)) : Promise.resolve([]),
    db.select({ id: schema.loyaltyCards.id, chainSlug: schema.loyaltyCards.chainSlug, last4: schema.loyaltyCards.last4 }).from(schema.loyaltyCards).where(eq(schema.loyaltyCards.householdId, householdId)),
  ]);
  const storeById = new Map(storeRows.map((s) => [s.id, s]));
  const conditionsById = new Map(dealRows.map((d) => [d.id, d.conditions]));
  const cardByChain = new Map(cards.map((c) => [c.chainSlug, c]));
  const out = new Map<string, StoreCardHint>();
  for (const i of items) {
    const store = i.storeId ? storeById.get(i.storeId) : undefined;
    if (!store) continue;
    const key = i.storeName ?? store.name;
    let h = out.get(key);
    if (!h) {
      const chain = chainBySlug(store.chainSlug);
      const card = cardByChain.get(store.chainSlug);
      h = { storeName: key, chainSlug: store.chainSlug, chainName: chain?.name ?? store.name, program: chain?.loyaltyProgram ?? null, card: card ? { id: card.id, last4: card.last4 } : null, couponUrl: couponPageFor(store.chainSlug), needsCard: [], needsCoupon: [] };
      out.set(key, h);
    }
    const cond = !i.checked && i.dealId ? conditionsById.get(i.dealId) : undefined;
    if (cond?.loyaltyRequired) h.needsCard.push(i.label);
    if (cond?.digitalCouponRequired) h.needsCoupon.push(i.label);
  }
  return [...out.values()];
}
