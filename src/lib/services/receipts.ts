import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Receipt, ShoppingListItem, StoredReceiptItem } from "@/db/schema";
import { CATALOG_BY_ID } from "@/data/catalog";
import { newId } from "@/lib/ids";
import { resolveChain } from "@/lib/ingest/chains";
import { extractSizes } from "@/lib/normalize";
import { deleteReceiptObservations, upsertObservationRows } from "@/lib/prices/store";
import { mergeReceipts, type ParsedReceipt } from "@/lib/receipts/parse";
import { NotAReceiptError, readReceipt, type ReceiptFile } from "@/lib/receipts/read";
import { reconcile, type ListItemLike, type Reconciliation } from "@/lib/receipts/reconcile";
import { receiptObservations } from "@/lib/receipts/prices";
import { activeList, completeTrip, ensureActiveList } from "./lists";
import { track } from "./events";
import { UserError } from "./users";

/** Scans a household can make in 24 hours (each one can call Claude). */
export const DAILY_SCAN_LIMIT = 15;
/** A trip finished by hand this recently, without a receipt, can still take its receipt. */
const LATE_RECEIPT_DAYS = 4;
export const MAX_RECEIPT_FILES = 4;
export const MAX_RECEIPT_BYTES = 3_500_000;
const ACCEPTED = /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf)$/;

type Who = { userId: string; householdId: string; zip: string | null };

/** The list a receipt is checked against: the active list, else a trip finished by hand in the last few days without one. */
async function targetFor(householdId: string): Promise<{ kind: "list" | "trip" | "none"; listId: string | null; tripId: string | null }> {
  const active = await activeList(householdId);
  if (active && active.items.some((i) => i.storeName !== "Pantry")) return { kind: "list", listId: active.list.id, tripId: null };
  const db = await getDb();
  const [trip] = await db.select().from(schema.trips).where(and(eq(schema.trips.householdId, householdId), isNull(schema.trips.receiptId), gte(schema.trips.completedAt, Date.now() - LATE_RECEIPT_DAYS * 86400000))).orderBy(desc(schema.trips.completedAt)).limit(1);
  if (trip) return { kind: "trip", listId: trip.listId, tripId: trip.id };
  return { kind: "none", listId: active?.list.id ?? null, tripId: null };
}

const toParsed = (r: Receipt): ParsedReceipt => ({
  storeName: r.storeName, storeZip: r.storeZip, purchasedAt: r.purchasedAt, items: r.items,
  subtotalCents: r.subtotalCents, taxCents: r.taxCents, totalCents: r.totalCents, printedSavingsCents: r.printedSavingsCents,
});

const asListLike = (i: ShoppingListItem): ListItemLike => ({ id: i.id, canonicalId: i.canonicalId, label: i.label, qty: i.qty, estPriceCents: i.estPriceCents, retailPriceCents: i.retailPriceCents, retailBasis: i.retailBasis, storeName: i.storeName, checked: i.checked });

async function listItemsOf(listId: string | null) {
  if (!listId) return [];
  const db = await getDb();
  return db.select().from(schema.shoppingListItems).where(eq(schema.shoppingListItems.listId, listId)).orderBy(schema.shoppingListItems.sortOrder);
}

export function decodeFiles(input: { mime: string; data: string }[]): ReceiptFile[] {
  if (!input.length) throw new UserError(400, "Add a photo of the receipt");
  if (input.length > MAX_RECEIPT_FILES) throw new UserError(400, `Up to ${MAX_RECEIPT_FILES} photos per receipt`);
  const files = input.map((f) => ({ mime: f.mime.toLowerCase(), data: Buffer.from(f.data.replace(/^data:[^,]*,/, ""), "base64") }));
  if (files.some((f) => !ACCEPTED.test(f.mime))) throw new UserError(400, "Send a photo (JPEG, PNG, WebP) or a PDF e-receipt");
  if (files.reduce((s, f) => s + f.data.length, 0) > MAX_RECEIPT_BYTES) throw new UserError(413, "That's too large. Try one photo at a time.");
  if (files.some((f) => f.data.length < 200)) throw new UserError(400, "That file is empty");
  return files;
}

/** Re-record what a receipt adds to price history (replacing anything it added before). */
async function recordPrices(r: Receipt, recon: Reconciliation, items: ShoppingListItem[], fallbackZip: string | null): Promise<number> {
  await deleteReceiptObservations(r.id);
  if (!r.chainSlug || !r.chainName) return 0;
  const zip = r.storeZip ?? fallbackZip;
  if (!zip) return 0;
  const byId = new Map(items.map((i) => [i.id, i]));
  const plannedSize = new Map<number, string>();
  for (const l of recon.lines) {
    const li = l.listItemId ? byId.get(l.listItemId) : null;
    if (!li?.unitLabel || !extractSizes(li.unitLabel).length) continue;
    // The planned deal's size stands in only when its planned sale price was what was paid (same product, same pack).
    const perPkgPlanned = li.estPriceCents / Math.max(1, li.qty);
    const perPkgPaid = l.paidCents / Math.max(1, l.qty);
    if (perPkgPlanned > 0 && perPkgPaid <= perPkgPlanned * 1.15 && perPkgPaid >= perPkgPlanned * 0.85) plannedSize.set(l.index, li.unitLabel.replace(/\bpkg\b/, "").trim());
  }
  const rows = receiptObservations(toParsed(r), recon, { receiptId: r.id, chainSlug: r.chainSlug, chainName: r.chainName, zip, plannedSize });
  const n = await upsertObservationRows(rows);
  const db = await getDb();
  await db.update(schema.receipts).set({ pricesRecorded: n }).where(eq(schema.receipts.id, r.id));
  return n;
}

/** Read a receipt (or another photo of one already scanned), line it up with the list, and record its prices. */
export async function scanReceipt(who: Who, files: ReceiptFile[], opts: { receiptId?: string | null } = {}): Promise<{ id: string }> {
  const db = await getDb();
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(schema.receipts).where(and(eq(schema.receipts.householdId, who.householdId), gte(schema.receipts.updatedAt, Date.now() - 86400000)));
  if (Number(n) >= DAILY_SCAN_LIMIT) throw new UserError(429, "That's a lot of receipts for one day. Try again tomorrow.");

  let existing: Receipt | null = null;
  if (opts.receiptId) {
    [existing] = await db.select().from(schema.receipts).where(and(eq(schema.receipts.id, opts.receiptId), eq(schema.receipts.householdId, who.householdId)));
    if (!existing) throw new UserError(404, "Receipt not found");
    if (existing.status === "applied") throw new UserError(409, "That trip is already finished");
  }
  let read: Awaited<ReturnType<typeof readReceipt>>;
  try { read = await readReceipt(files); } catch (e) { if (e instanceof NotAReceiptError) throw new UserError(422, e.message); throw e; }
  const parsed = existing ? mergeReceipts(toParsed(existing), read.receipt) : read.receipt;
  const chain = parsed.storeName ? resolveChain(parsed.storeName) : null;
  const target = existing ? { listId: existing.listId } : await targetFor(who.householdId);
  const values = {
    listId: target.listId, method: existing && existing.method === "ai" ? "ai" as const : read.method, storeName: parsed.storeName?.slice(0, 80) ?? null,
    chainSlug: chain?.slug ?? null, chainName: chain?.name ?? null, storeZip: parsed.storeZip, purchasedAt: parsed.purchasedAt,
    subtotalCents: parsed.subtotalCents, taxCents: parsed.taxCents, totalCents: parsed.totalCents, printedSavingsCents: parsed.printedSavingsCents,
    items: parsed.items as StoredReceiptItem[], parts: (existing?.parts ?? 0) + 1, updatedAt: Date.now(),
  };
  let id: string;
  if (existing) { id = existing.id; await db.update(schema.receipts).set(values).where(eq(schema.receipts.id, id)); }
  else { id = newId(); await db.insert(schema.receipts).values({ id, householdId: who.householdId, userId: who.userId, status: "scanned", ...values }); }
  const [r] = await db.select().from(schema.receipts).where(eq(schema.receipts.id, id));
  const items = await listItemsOf(r.listId);
  const recon = reconcile(toParsed(r), items.map(asListLike));
  const prices = await recordPrices(r, recon, items, who.zip);
  await track(who.userId, "receipt.scanned", { receiptId: id, method: read.method, items: parsed.items.length, quality: recon.quality, prices, part: values.parts, matched: recon.plan.itemsBought });
  return { id };
}

export type ReceiptView = { receipt: Receipt; recon: Reconciliation; items: ShoppingListItem[]; target: "list" | "trip" | "none"; tripSlug: string | null };

export async function receiptView(householdId: string, id: string): Promise<ReceiptView> {
  const db = await getDb();
  const [receipt] = await db.select().from(schema.receipts).where(and(eq(schema.receipts.id, id), eq(schema.receipts.householdId, householdId)));
  if (!receipt) throw new UserError(404, "Receipt not found");
  const items = await listItemsOf(receipt.listId);
  let target: ReceiptView["target"] = "none";
  let tripSlug: string | null = null;
  if (receipt.tripId) {
    const [t] = await db.select().from(schema.trips).where(eq(schema.trips.id, receipt.tripId));
    tripSlug = t?.shareSlug ?? null;
    target = "trip";
  } else if (receipt.listId) {
    const [list] = await db.select().from(schema.shoppingLists).where(eq(schema.shoppingLists.id, receipt.listId));
    target = list?.status === "active" ? "list" : list ? "trip" : "none";
  }
  return { receipt, recon: reconcile(toParsed(receipt), items.map(asListLike)), items, target, tripSlug };
}

export async function listReceipts(householdId: string, limit = 30) {
  const db = await getDb();
  return db.select({
    id: schema.receipts.id, status: schema.receipts.status, storeName: schema.receipts.storeName, chainName: schema.receipts.chainName,
    purchasedAt: schema.receipts.purchasedAt, totalCents: schema.receipts.totalCents, itemCount: sql<number>`json_array_length(${schema.receipts.items})`,
    tripId: schema.receipts.tripId, createdAt: schema.receipts.createdAt, pricesRecorded: schema.receipts.pricesRecorded,
  }).from(schema.receipts).where(eq(schema.receipts.householdId, householdId)).orderBy(desc(schema.receipts.createdAt)).limit(limit);
}

/** Real (receipt-backed) savings to date, for the dashboard. */
export async function receiptSavings(householdId: string) {
  const db = await getDb();
  const [r] = await db.select({ trips: sql<number>`count(*)`, savings: sql<number>`coalesce(sum(${schema.trips.savingsCents}), 0)`, spent: sql<number>`coalesce(sum(${schema.trips.totalCents}), 0)` })
    .from(schema.trips).where(and(eq(schema.trips.householdId, householdId), sql`${schema.trips.receiptId} is not null`));
  return { trips: Number(r.trips), savingsCents: Number(r.savings), spentCents: Number(r.spent) };
}

/** The scan the household hasn't finished yet, if any (for the dashboard and list prompts). */
export async function pendingReceipt(householdId: string) {
  const db = await getDb();
  const [r] = await db.select({ id: schema.receipts.id, chainName: schema.receipts.chainName, createdAt: schema.receipts.createdAt }).from(schema.receipts)
    .where(and(eq(schema.receipts.householdId, householdId), eq(schema.receipts.status, "scanned"), gte(schema.receipts.createdAt, Date.now() - 3 * 86400000))).orderBy(desc(schema.receipts.createdAt)).limit(1);
  return r ?? null;
}

export async function deleteReceipt(householdId: string, id: string) {
  const db = await getDb();
  const [r] = await db.select().from(schema.receipts).where(and(eq(schema.receipts.id, id), eq(schema.receipts.householdId, householdId)));
  if (!r) throw new UserError(404, "Receipt not found");
  await deleteReceiptObservations(id);
  await db.delete(schema.receipts).where(eq(schema.receipts.id, id));
  // A trip it finished keeps its items and totals, but no longer claims a receipt behind them.
  if (r.tripId) await db.update(schema.trips).set({ receiptId: null }).where(eq(schema.trips.id, r.tripId));
}

const titleCase = (s: string) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase());
const basisFor = (b: Reconciliation["lines"][number]["basis"]): "store" | "history" | "typical" => (b === "receipt" || b === "store" ? "store" : b === "history" ? "history" : b === "typical" ? "typical" : "store");

/**
 * Finish the trip from the receipt: check off what was bought at what was actually paid, add what was bought that
 * wasn't on the list, and record the trip with the receipt's own totals. List items the receipt doesn't show stay on
 * a fresh list so nothing planned is lost.
 */
export async function applyReceipt(householdId: string, userId: string, id: string): Promise<{ tripId: string; shareSlug: string; carriedOver: number }> {
  const view = await receiptView(householdId, id);
  const { receipt, recon } = view;
  if (receipt.status === "applied" && receipt.tripId && view.tripSlug) return { tripId: receipt.tripId, shareSlug: view.tripSlug, carriedOver: 0 };
  const db = await getDb();
  let listId = receipt.listId;
  if (view.target === "none" || !listId) { listId = (await ensureActiveList(householdId, userId)).list.id; }
  const now = Date.now();
  const chainName = receipt.chainName ?? "Store";

  // Lines grouped by the list item they bought.
  const byItem = new Map<string, Reconciliation["lines"]>();
  for (const l of recon.lines) if (l.listItemId) byItem.set(l.listItemId, [...(byItem.get(l.listItemId) ?? []), l]);
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${schema.shoppingListItems.sortOrder}), 0)` }).from(schema.shoppingListItems).where(eq(schema.shoppingListItems.listId, listId));
  let sort = Number(max);
  await db.transaction(async (tx) => {
    for (const [itemId, ls] of byItem) {
      const li = view.items.find((i) => i.id === itemId);
      const paid = ls.reduce((s, l) => s + l.paidCents, 0);
      const regular = ls.reduce((s, l) => s + l.regularCents, 0);
      const basis = ls.find((l) => l.basis)?.basis ?? null;
      await tx.update(schema.shoppingListItems).set({
        checked: true, checkedBy: li?.checkedBy ?? userId, estPriceCents: paid, retailPriceCents: Math.max(regular, paid), retailBasis: basisFor(basis),
        detail: [li?.detail, "on your receipt"].filter(Boolean).join(" · ").slice(0, 160), updatedAt: now,
      }).where(eq(schema.shoppingListItems.id, itemId));
    }
    for (const l of recon.lines.filter((x) => !x.listItemId)) {
      const c = l.canonicalId ? CATALOG_BY_ID[l.canonicalId] : null;
      const it = receipt.items[l.index];
      await tx.insert(schema.shoppingListItems).values({
        id: newId(), listId: listId!, canonicalId: c?.id ?? null, dealId: null, storeId: null, storeName: chainName, label: titleCase(l.name).slice(0, 80),
        detail: it.discountCents > 0 ? "From your receipt · on sale" : "From your receipt", qty: l.weightLb ? 1 : l.qty,
        unitLabel: l.weightLb ? `${l.weightLb} lb` : it.sizeText, estPriceCents: l.paidCents, retailPriceCents: Math.max(l.regularCents, l.paidCents), retailBasis: basisFor(l.basis),
        category: c?.category ?? (l.isFood ? "Other" : "Non-food"), aisle: c?.aisle ?? "Other", checked: true, checkedBy: userId, addedBy: userId, sortOrder: ++sort, updatedAt: now,
      });
    }
  });

  const totals = { totalCents: recon.totalCents, savingsCents: recon.savingsCents, taxCents: recon.taxCents, receiptId: receipt.id, storeNames: receipt.chainName ? [receipt.chainName] : undefined };
  let tripId: string, shareSlug: string, carriedOver = 0;
  if (view.target === "trip" && !receipt.tripId) {
    // The trip was finished by hand already: put the receipt's numbers on it.
    const [trip] = await db.select().from(schema.trips).where(and(eq(schema.trips.listId, listId), eq(schema.trips.householdId, householdId)));
    if (!trip) throw new UserError(404, "Trip not found");
    const counted = (await listItemsOf(listId)).filter((i) => i.checked && i.storeName !== "Pantry");
    await db.update(schema.trips).set({ totalCents: totals.totalCents, savingsCents: totals.savingsCents, retailCents: totals.totalCents + totals.savingsCents, taxCents: totals.taxCents, receiptId: receipt.id, itemCount: counted.length, storeNames: totals.storeNames ?? trip.storeNames }).where(eq(schema.trips.id, trip.id));
    tripId = trip.id; shareSlug = trip.shareSlug;
  } else {
    // Listed but not on this receipt: not bought here (or bought at another store, whose receipt comes next). They move
    // to a fresh list, checked or not, so this trip counts exactly what the receipt shows and nothing planned is lost.
    const leftover = (await listItemsOf(listId)).filter((i) => !byItem.has(i.id) && i.storeName !== "Pantry" && i.detail?.startsWith("From your receipt") !== true);
    if (leftover.length) {
      const newListId = newId();
      await db.insert(schema.shoppingLists).values({ id: newListId, householdId, planId: null, name: "Still to buy", status: "active", version: 1, createdBy: userId, createdAt: now + 1, updatedAt: now + 1 });
      for (const i of leftover) await db.update(schema.shoppingListItems).set({ listId: newListId, updatedAt: now }).where(eq(schema.shoppingListItems.id, i.id));
      carriedOver = leftover.length;
    }
    const t = await completeTrip(householdId, userId, listId, { receipt: totals });
    tripId = t.tripId; shareSlug = t.shareSlug;
  }
  await db.update(schema.receipts).set({ status: "applied", tripId, listId, updatedAt: now }).where(eq(schema.receipts.id, receipt.id));
  await track(userId, "receipt.applied", { receiptId: receipt.id, tripId, totalCents: totals.totalCents, savingsCents: totals.savingsCents, exactSavingsCents: recon.exactSavingsCents, carriedOver });
  return { tripId, shareSlug, carriedOver };
}
