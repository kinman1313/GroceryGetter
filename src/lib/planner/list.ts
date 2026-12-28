import { AISLE_ORDER } from "@/data/catalog";
import { fmtCents, fmtUnitPrice } from "@/lib/money";
import { fmtQty } from "@/lib/normalize/units";

const trimNum = (n: number) => (Math.round(n * 100) / 100).toString();
import type { ListLine, PantryStock, PlanCatalog, PlanDeal, PlanStore, PlannedSlot, PriceIndex } from "./types";
import { regularUnitPrice } from "./pricing";
import { WALMART_EVERYDAY_NOTE, WALMART_PRICE_NOTE } from "@/lib/walmart-copy";
import { dealNameFitsProduct } from "@/lib/normalize/match";

export type Need = { canonicalId: string; qty: number; recipes: Set<string> };

/** Aggregate ingredient needs across the plan (scaled to servings), skipping optional ingredients. */
export function aggregateNeeds(slots: PlannedSlot[]): Map<string, Need> {
  const needs = new Map<string, Need>();
  for (const s of slots) {
    const scale = s.servings / s.recipe.servings;
    for (const ing of s.recipe.ingredients) {
      if (ing.optional) continue;
      let n = needs.get(ing.canonicalId);
      if (!n) needs.set(ing.canonicalId, (n = { canonicalId: ing.canonicalId, qty: 0, recipes: new Set() }));
      n.qty += ing.qty * scale;
      n.recipes.add(s.recipe.name);
    }
  }
  return needs;
}

/** True when this line must be bought as whole packages: the ad is for a fixed package (not per-lb), or it is produce normally sold only bagged. */
export function wholePackageOnly(item: PlanCatalog[string], deal: PlanDeal | null): boolean {
  if (deal) return deal.dealType !== "per_lb" && deal.packageQty != null && deal.packageQty > 0;
  return item.tags.includes("bagged");
}

const isByWeight = (item: PlanCatalog[string]) => item.baseUnit === "oz" && (item.tags.includes("by_weight") || item.category === "Meat & Seafood" || item.category === "Deli");

/**
 * Turn needs into purchasable packages per store. Weight items round to ¼ lb, packaged goods to
 * whole packages (respecting "must buy N" conditions). Pantry stock is consumed first.
 */
export function buildShoppingList(slots: PlannedSlot[], catalog: PlanCatalog, prices: PriceIndex, pantry: PantryStock, stores: PlanStore[]): ListLine[] {
  const needs = aggregateNeeds(slots);
  const lines: ListLine[] = [];
  // Primary store = where most deal items are; non-deal staples are assigned there.
  const dealCounts = new Map<string, number>();
  for (const n of needs.values()) {
    const o = prices[n.canonicalId];
    if (o?.store) dealCounts.set(o.store.id, (dealCounts.get(o.store.id) || 0) + 1);
  }
  const primary = [...stores].sort((a, b) => (dealCounts.get(b.id) || 0) - (dealCounts.get(a.id) || 0) || a.distanceMiles - b.distanceMiles)[0] ?? null;

  for (const need of needs.values()) {
    const item = catalog[need.canonicalId];
    if (!item) continue;
    const offer = prices[need.canonicalId];
    const stock = pantry[need.canonicalId] ?? 0;
    let remaining = need.qty;
    if (stock > 0) {
      const used = Math.min(stock, remaining);
      remaining -= used;
      if (remaining <= 1e-6) {
        lines.push({
          canonicalId: item.id, label: item.name.split("(")[0].trim(), detail: `In your pantry · used by ${[...need.recipes].slice(0, 2).join(", ")}`, qty: 0, unitLabel: "pantry",
          estPriceCents: 0, retailPriceCents: 0, retailBasis: "typical", category: item.category, aisle: item.aisle, storeId: null, storeName: "Pantry", dealId: null, sortOrder: 0, fromPantry: true, sponsorshipId: null, isStaple: item.pantryStaple, usedFraction: 1, baseQty: 0,
        });
        continue;
      }
    }
    const deal = offer?.deal ?? null;
    const store = offer?.store ?? primary;
    const baselineCents = (item.baselinePricePerUnitMicros / 1_000_000) * 100;
    // What savings are measured against: the store's own regular price when its ad printed one, else the typical price.
    const regular = regularUnitPrice(item, deal);
    const regularCents = (regular.micros / 1_000_000) * 100;
    let qty: number, unit: string, est: number, retail: number, detail: string, baseQty: number;
    // Loose produce and meat are bought by the quarter pound. A bag, tray or family pack is bought whole: an ad for a
    // 5 lb bag at $3.99 is $3.99 even when the recipes need a pound.
    if (item.baseUnit === "oz" && !wholePackageOnly(item, deal) && (isByWeight(item) || deal?.dealType === "per_lb")) {
      const lbs = Math.max(0.25, Math.ceil((remaining / 16) * 4) / 4);
      qty = lbs; unit = "lb"; baseQty = lbs * 16;
      const perLbCents = ((deal?.pricePerUnitMicros ?? item.baselinePricePerUnitMicros) / 1_000_000) * 16 * 100;
      est = Math.round(perLbCents * lbs);
      retail = Math.round(regularCents * 16 * lbs);
      detail = `${trimNum(lbs)} lb @ ${fmtCents(Math.round(perLbCents))}/lb`;
    } else {
      const pkg = deal?.packageQty && deal.packageQty > 0 ? deal.packageQty : item.typicalPackageQty;
      let packs = Math.max(1, Math.ceil(remaining / pkg - 1e-6));
      const minQty = deal?.conditions.minQty ?? (deal?.dealType === "multi" && deal.qtyRequired > 1 && deal.conditions.minQty ? deal.qtyRequired : null);
      if (minQty && packs < minQty) packs = minQty;
      if (deal?.dealType === "bogo" && packs % 2 === 1) packs += 1; // the free one is yours anyway
      qty = packs; unit = `${fmtQty(pkg, item.baseUnit)} pkg`; baseQty = packs * pkg;
      const perPkgCents = deal?.priceCents != null ? deal.priceCents : Math.round(baselineCents * pkg);
      est = Math.round(perPkgCents * packs);
      retail = Math.round(regularCents * pkg * packs);
      detail = `${packs} × ${fmtQty(pkg, item.baseUnit)} @ ${fmtCents(perPkgCents)}`;
    }
    if (deal?.everyday) {
      // A store's everyday price: what it costs there, with no sale or savings to claim.
      const bits = [...(unit === "lb" ? [] : [fmtUnitPrice(deal.pricePerUnitMicros, item.baseUnit)]), deal.source === "walmart" ? WALMART_EVERYDAY_NOTE : "everyday price"];
      if (deal.status === "suspect") bits.push("⚠ shoppers flagged this price");
      detail += ` · ${bits.join(" · ")}`;
    } else if (deal) {
      // One unit per line: a per-lb line already says its price per lb, so it is not repeated (or restated in ¢/oz) in the notes.
      const bits = [`${Math.round(deal.discountPct * 100)}% off`, ...(unit === "lb" ? [] : [fmtUnitPrice(deal.pricePerUnitMicros, item.baseUnit)])];
      if (deal.dealType === "bogo") bits.unshift("BOGO");
      const regEach = item.baseUnit === "oz" && unit === "lb" ? `${fmtCents(Math.round(regularCents * 16))}/lb` : fmtCents(Math.round(regularCents * (deal.packageQty && deal.packageQty > 0 ? deal.packageQty : item.typicalPackageQty)));
      bits.push(regular.basis === "store" ? `reg. ${regEach}` : regular.basis === "history" ? `vs ${regEach} at this store lately` : `vs ~${regEach} typical`);
      if (deal.conditions.loyaltyRequired) bits.push(store?.loyaltyProgram ? `needs ${store.loyaltyProgram}` : "needs loyalty card");
      if (deal.conditions.digitalCouponRequired) bits.push("clip digital coupon");
      if (deal.conditions.limit) bits.push(`limit ${deal.conditions.limit}`);
      if (deal.source === "walmart") bits.push(WALMART_PRICE_NOTE);
      if (deal.status === "suspect") bits.push("⚠ shoppers flagged this deal");
      detail += ` · ${bits.join(" · ")}`;
    } else detail += " · regular price (est.)";
    if (offer?.sponsored) detail += ` · Sponsored: ${offer.sponsored.brand}`;
    lines.push({
      canonicalId: item.id, label: deal ? cleanDealName(deal.rawName, item.name) : item.name.split("(")[0].trim(), detail, qty, unitLabel: unit, estPriceCents: est, retailPriceCents: deal?.everyday ? est : Math.max(retail, est), retailBasis: deal ? regular.basis : "typical",
      category: item.category, aisle: item.aisle, storeId: store?.id ?? null, storeName: store?.name ?? "Any store", dealId: deal?.id ?? null, sortOrder: 0, fromPantry: false, sponsorshipId: offer?.sponsored?.id ?? null, baseQty,
      isStaple: item.pantryStaple, usedFraction: Math.min(1, remaining / Math.max(remaining, qty * (unit === "lb" ? 16 : (deal?.packageQty && deal.packageQty > 0 ? deal.packageQty : item.typicalPackageQty)))),
    });
  }
  const aisleRank = (a: string) => { const i = AISLE_ORDER.indexOf(a); return i < 0 ? 99 : i; };
  lines.sort((a, b) => a.storeName.localeCompare(b.storeName) || aisleRank(a.aisle) - aisleRank(b.aisle) || a.label.localeCompare(b.label));
  lines.forEach((l, i) => (l.sortOrder = i));
  return lines;
}

function cleanDealName(raw: string, fallback: string) {
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s || s.length > 70) return fallback.split("(")[0].trim();
  return s.replace(/\b(\w)(\w*)/g, (_, a: string, b: string) => (b === b.toUpperCase() && b.length > 2 ? a + b.toLowerCase() : a + b));
}

/**
 * A line bought on sale: priced from a store's offer and cheaper than its regular price. A store's everyday price
 * (Walmart's) carries a deal id, for the add-to-cart link, but is not on sale.
 */
export const lineOnSale = (l: Pick<ListLine, "dealId" | "estPriceCents" | "retailPriceCents">) => Boolean(l.dealId) && l.retailPriceCents > l.estPriceCents;

export const listTotals = (lines: ListLine[]) => {
  const totalCents = lines.reduce((s, l) => s + l.estPriceCents, 0);
  const retailCents = lines.reduce((s, l) => s + l.retailPriceCents, 0);
  const staplesCents = lines.filter((l) => l.isStaple).reduce((s, l) => s + l.estPriceCents, 0);
  return { totalCents, retailCents, savingsCents: retailCents - totalCents, staplesCents };
};

export type ListProblem = { canonicalId: string; label: string; reason: string };

/**
 * Recipe-to-product reconciliation: every ingredient a plan needs must come out of the pantry or onto the list in
 * enough quantity, and a priced ad item must be the food the recipe asked for. An empty result means the list
 * covers the menu. (A plan whose beef dinners were priced as pork steaks would fail the second check.)
 */
export function reconcileShoppingList(slots: PlannedSlot[], list: ListLine[], catalog: PlanCatalog, pantry: PantryStock, dealNames: Map<string, string> = new Map()): ListProblem[] {
  const problems: ListProblem[] = [];
  for (const need of aggregateNeeds(slots).values()) {
    const item = catalog[need.canonicalId];
    if (!item) { problems.push({ canonicalId: need.canonicalId, label: need.canonicalId, reason: "not in the product catalog, so it cannot be priced" }); continue; }
    const fromPantry = Math.min(pantry[need.canonicalId] ?? 0, need.qty);
    const bought = list.filter((l) => l.canonicalId === need.canonicalId && !l.fromPantry).reduce((s, l) => s + (l.baseQty ?? 0), 0);
    const pantryLine = list.some((l) => l.canonicalId === need.canonicalId && l.fromPantry);
    if (need.qty - fromPantry > 1e-6 && bought + 1e-6 < (need.qty - fromPantry) * 0.999) problems.push({ canonicalId: need.canonicalId, label: item.name, reason: `needs ${trimNum(need.qty - fromPantry)} ${item.baseUnit} but the list buys ${trimNum(bought)}` });
    else if (need.qty - fromPantry <= 1e-6 && !pantryLine && bought === 0) problems.push({ canonicalId: need.canonicalId, label: item.name, reason: "has no list line" });
  }
  for (const l of list) {
    const raw = l.dealId ? dealNames.get(l.dealId) : null;
    if (raw && !dealNameFitsProduct(raw, l.canonicalId)) problems.push({ canonicalId: l.canonicalId, label: l.label, reason: `priced from an ad item ("${raw}") that is a different food` });
  }
  return problems;
}
