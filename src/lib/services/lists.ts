import { regularIsPlausible } from "@/lib/planner/pricing";
import { WALMART_EVERYDAY_NOTE, WALMART_PRICE_NOTE } from "@/lib/walmart-copy";
import { storeRegularCents } from "@/lib/normalize";
import { env } from "@/lib/env";
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { ShoppingList, ShoppingListItem } from "@/db/schema";
import { CATALOG_BY_ID } from "@/data/catalog";
import { matchCanonical } from "@/lib/normalize";
import { newId, shortCode } from "@/lib/ids";
import { UserError } from "./users";
import { track } from "./events";
import { rememberStaplesFromList } from "./pantry";

export async function activeList(householdId: string): Promise<{ list: ShoppingList; items: ShoppingListItem[] } | null> {
  const db = await getDb();
  const [list] = await db.select().from(schema.shoppingLists).where(and(eq(schema.shoppingLists.householdId, householdId), eq(schema.shoppingLists.status, "active"))).orderBy(desc(schema.shoppingLists.createdAt)).limit(1);
  if (!list) return null;
  const items = await db.select().from(schema.shoppingListItems).where(eq(schema.shoppingListItems.listId, list.id)).orderBy(asc(schema.shoppingListItems.sortOrder), asc(schema.shoppingListItems.label));
  return { list, items };
}

export async function getList(householdId: string, listId: string) {
  const db = await getDb();
  const [list] = await db.select().from(schema.shoppingLists).where(and(eq(schema.shoppingLists.id, listId), eq(schema.shoppingLists.householdId, householdId)));
  if (!list) throw new UserError(404, "List not found");
  const items = await db.select().from(schema.shoppingListItems).where(eq(schema.shoppingListItems.listId, list.id)).orderBy(asc(schema.shoppingListItems.sortOrder), asc(schema.shoppingListItems.label));
  return { list, items };
}

/** Create a blank list (free users without a plan still get a shared household list). */
export async function ensureActiveList(householdId: string, userId: string) {
  const existing = await activeList(householdId);
  if (existing) return existing;
  const db = await getDb();
  const id = newId();
  await db.insert(schema.shoppingLists).values({ id, householdId, planId: null, name: "Shopping list", status: "active", version: 1, createdBy: userId, updatedAt: Date.now() });
  return { list: (await db.select().from(schema.shoppingLists).where(eq(schema.shoppingLists.id, id)))[0], items: [] as ShoppingListItem[] };
}

async function bump(listId: string) {
  const db = await getDb();
  await db.update(schema.shoppingLists).set({ version: sql`${schema.shoppingLists.version} + 1`, updatedAt: Date.now() }).where(eq(schema.shoppingLists.id, listId));
}

export async function setItemChecked(householdId: string, userId: string, itemId: string, checked: boolean) {
  const db = await getDb();
  const [item] = await db.select({ item: schema.shoppingListItems, list: schema.shoppingLists }).from(schema.shoppingListItems).innerJoin(schema.shoppingLists, eq(schema.shoppingLists.id, schema.shoppingListItems.listId)).where(eq(schema.shoppingListItems.id, itemId));
  if (!item || item.list.householdId !== householdId) throw new UserError(404, "Item not found");
  await db.update(schema.shoppingListItems).set({ checked, checkedBy: checked ? userId : null, cartStatus: null, updatedAt: Date.now() }).where(eq(schema.shoppingListItems.id, itemId));
  await bump(item.list.id);
}

export async function addListItem(householdId: string, userId: string, input: { label: string; qty?: number; storeId?: string | null; storeName?: string | null; estPriceCents?: number | null; dealId?: string | null }) {
  const label = input.label.trim().slice(0, 80);
  if (!label) throw new UserError(400, "Type an item");
  const { list } = await ensureActiveList(householdId, userId);
  const db = await getDb();
  const match = matchCanonical(label, { threshold: 0.55 });
  const c = match ? CATALOG_BY_ID[match.item.id] : null;
  let storeName = input.storeName ?? null;
  if (input.storeId && !storeName) storeName = (await db.select().from(schema.stores).where(eq(schema.stores.id, input.storeId)))[0]?.name ?? null;
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${schema.shoppingListItems.sortOrder}), 0)` }).from(schema.shoppingListItems).where(eq(schema.shoppingListItems.listId, list.id));
  const qty = input.qty ?? 1;
  let est = input.estPriceCents ?? (c ? Math.round((c.baselinePricePerUnit * c.typicalPackageQty) * 100 * qty) : 0);
  let retail = est;
  let retailBasis: "store" | "history" | "typical" = "typical";
  let detail = "Added by hand";
  let dealId: string | null = null;
  let unitLabel = c ? `${c.typicalPackageQty} ${c.baseUnit}` : "ea";
  if (input.dealId) {
    const [found] = await db.select().from(schema.deals).where(eq(schema.deals.id, input.dealId));
    // A sample (demo) ad is never put on a live shopping list.
    const deal = found && (found.source !== "demo" || env.demoDealsAllowed) ? found : undefined;
    if (deal) {
      dealId = deal.id;
      storeName = storeName ?? deal.chainName;
      if (deal.priceCents != null) est = Math.round(deal.priceCents * qty);
      const canon = deal.canonicalId ? CATALOG_BY_ID[deal.canonicalId] : null;
      if (canon && deal.packageQty) unitLabel = `${Math.round(deal.packageQty * 100) / 100} ${deal.packageUnit}`;
      // Savings against the store's own regular price when its ad printed one; else one learned from its past prices; else the typical price.
      // A printed or learned "regular" far above the typical price per unit is a mislabeled ad, never a real saving.
      const believable = (cents: number | null) => cents != null && !(canon && deal.packageQty && !regularIsPlausible((cents / 100 / deal.packageQty) * 1_000_000, canon.baselinePricePerUnit * 1_000_000)) ? cents : null;
      const storeReg = deal.source !== "demo" ? believable(storeRegularCents(deal.priceCents, deal.originalPriceCents)) : null;
      const learnedReg = deal.source !== "demo" ? believable(storeRegularCents(deal.priceCents, deal.historyRegularCents)) : null;
      if (storeReg != null) { retail = Math.round(storeReg * qty); retailBasis = "store"; }
      else if (learnedReg != null) { retail = Math.round(learnedReg * qty); retailBasis = "history"; }
      else if (canon && deal.packageQty) retail = Math.round(canon.baselinePricePerUnit * deal.packageQty * 100 * qty);
      else retail = est;
      retail = deal.everyday ? est : Math.max(retail, est);
      // An everyday price (Walmart's) is not a sale: no "% off".
      const bits = [deal.everyday ? WALMART_EVERYDAY_NOTE : deal.source === "walmart" ? WALMART_PRICE_NOTE : "From this week's ad"];
      if (!deal.everyday && deal.discountPct && deal.discountPct > 0) bits.push(`${Math.round(deal.discountPct * 100)}% off`); if (deal.conditions.loyaltyRequired) bits.push("with card"); if (deal.conditions.digitalCouponRequired) bits.push("digital coupon"); if (deal.conditions.limit) bits.push(`limit ${deal.conditions.limit}`);
      detail = bits.join(" · ");
    }
  }
  const [row] = await db.insert(schema.shoppingListItems).values({
    id: newId(), listId: list.id, canonicalId: c?.id ?? null, dealId, storeId: input.storeId ?? null, storeName: storeName ?? "Any store", label, detail,
    qty, unitLabel, estPriceCents: est, retailPriceCents: retail, retailBasis, category: c?.category ?? "Other", aisle: c?.aisle ?? "Other",
    checked: false, checkedBy: null, addedBy: userId, sortOrder: Number(max) + 1, updatedAt: Date.now(),
  }).returning();
  await bump(list.id);
  return row;
}

export async function removeListItem(householdId: string, itemId: string) {
  const db = await getDb();
  const [row] = await db.select({ item: schema.shoppingListItems, list: schema.shoppingLists }).from(schema.shoppingListItems).innerJoin(schema.shoppingLists, eq(schema.shoppingLists.id, schema.shoppingListItems.listId)).where(eq(schema.shoppingListItems.id, itemId));
  if (!row || row.list.householdId !== householdId) throw new UserError(404, "Item not found");
  await db.delete(schema.shoppingListItems).where(eq(schema.shoppingListItems.id, itemId));
  await bump(row.list.id);
}

/** After a cart handoff: check off what went into the cart, flag what the retailer didn't have. */
export async function markCartResult(listId: string, userId: string, addedIds: string[], missedIds: string[]) {
  const db = await getDb();
  const now = Date.now();
  if (addedIds.length) await db.update(schema.shoppingListItems).set({ checked: true, checkedBy: userId, cartStatus: "kroger", updatedAt: now }).where(and(eq(schema.shoppingListItems.listId, listId), inArray(schema.shoppingListItems.id, addedIds)));
  if (missedIds.length) await db.update(schema.shoppingListItems).set({ cartStatus: "kroger_missing", updatedAt: now }).where(and(eq(schema.shoppingListItems.listId, listId), inArray(schema.shoppingListItems.id, missedIds)));
  await bump(listId);
}

export async function clearChecked(householdId: string, listId: string) {
  const { list } = await getList(householdId, listId);
  const db = await getDb();
  await db.update(schema.shoppingListItems).set({ checked: false, checkedBy: null, cartStatus: null, updatedAt: Date.now() }).where(eq(schema.shoppingListItems.listId, list.id));
  await bump(list.id);
}

/** Bulk check or uncheck all items on a shopping list in one synced version bump. */
export async function setAllChecked(householdId: string, listId: string, userId: string, checked: boolean) {
  const { list } = await getList(householdId, listId);
  const db = await getDb();
  const where = checked
    ? and(
        eq(schema.shoppingListItems.listId, list.id),
        or(isNull(schema.shoppingListItems.storeName), ne(schema.shoppingListItems.storeName, "Pantry")),
      )
    : eq(schema.shoppingListItems.listId, list.id);
  await db
    .update(schema.shoppingListItems)
    .set({ checked, checkedBy: checked ? userId : null, cartStatus: null, updatedAt: Date.now() })
    .where(where);
  await bump(list.id);
}

export type ReceiptTotals = { totalCents: number; savingsCents: number; taxCents: number; receiptId: string; storeNames?: string[] };

/** Complete the trip: freeze totals, mint a share slug, remember staples, archive the list. A scanned receipt supplies exact totals. */
export async function completeTrip(householdId: string, userId: string, listId: string, input: { actualTotalCents?: number | null; receipt?: ReceiptTotals } = {}) {
  const { list, items } = await getList(householdId, listId);
  const db = await getDb();
  const bought = items.filter((i) => i.checked && i.storeName !== "Pantry");
  const counted = bought.length ? bought : items.filter((i) => i.storeName !== "Pantry");
  const estTotal = counted.reduce((s, i) => s + i.estPriceCents, 0);
  const retail = counted.reduce((s, i) => s + i.retailPriceCents, 0);
  const r = input.receipt;
  const totalCents = r ? r.totalCents : input.actualTotalCents && input.actualTotalCents > 0 ? input.actualTotalCents : estTotal;
  const savingsCents = r ? Math.max(0, r.savingsCents) : Math.max(0, retail - totalCents);
  const retailCents = r ? totalCents + savingsCents : Math.max(retail, totalCents);
  let mealCount = 0, householdSize = 1;
  if (list.planId) {
    const [plan] = await db.select().from(schema.mealPlans).where(eq(schema.mealPlans.id, list.planId));
    if (plan) { householdSize = plan.constraints.householdSize; mealCount = plan.constraints.days * plan.constraints.mealsPerDay; }
  }
  if (!list.planId) {
    const members = await db.select().from(schema.householdMembers).where(eq(schema.householdMembers.householdId, householdId));
    householdSize = Math.max(1, members.length);
  }
  const storeNames = r?.storeNames?.length ? r.storeNames : [...new Set(counted.map((i) => (i.storeName ?? "").split(" – ")[0]).filter((s) => s && s !== "Any store"))];
  const tripId = newId();
  const shareSlug = shortCode(8).toLowerCase();
  await db.transaction(async (tx) => {
    await tx.insert(schema.trips).values({ id: tripId, householdId, listId, planId: list.planId, completedBy: userId, totalCents, retailCents, savingsCents, itemCount: counted.length, mealCount, householdSize, storeNames, shareSlug, shareEnabled: true, receiptId: r?.receiptId ?? null, taxCents: r?.taxCents ?? null, completedAt: Date.now() });
    await tx.update(schema.shoppingLists).set({ status: "completed", updatedAt: Date.now(), version: sql`${schema.shoppingLists.version} + 1` }).where(eq(schema.shoppingLists.id, list.id));
    if (list.planId) await tx.update(schema.mealPlans).set({ status: "completed" }).where(eq(schema.mealPlans.id, list.planId));
  });
  const staples = await rememberStaplesFromList(householdId, userId, list.id);
  await track(userId, "trip.completed", { tripId, totalCents, savingsCents, items: counted.length, staplesRemembered: staples, receipt: Boolean(r) });
  return { tripId, shareSlug, totalCents, savingsCents, retailCents, itemCount: counted.length, mealCount, householdSize, storeNames };
}