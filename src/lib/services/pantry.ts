import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { CATALOG, CATALOG_BY_ID } from "@/data/catalog";
import { matchCanonical } from "@/lib/normalize";
import { newId } from "@/lib/ids";
import { UserError } from "./users";

export async function listPantry(householdId: string) {
  const db = await getDb();
  return db.select().from(schema.pantryItems).where(eq(schema.pantryItems.householdId, householdId)).orderBy(asc(schema.pantryItems.label));
}

/** Add a pantry item by free text ("olive oil", "2 lb rice"); we map it to a canonical product when we can. */
export async function addPantryItem(householdId: string, userId: string, input: { label: string; canonicalId?: string | null; qty?: number | null; unit?: string | null }) {
  const label = input.label.trim().slice(0, 80);
  if (!label) throw new UserError(400, "Type what you have");
  let canonicalId = input.canonicalId && CATALOG_BY_ID[input.canonicalId] ? input.canonicalId : null;
  if (!canonicalId) canonicalId = matchCanonical(label, { threshold: 0.55 })?.item.id ?? null;
  const db = await getDb();
  const existing = canonicalId ? (await db.select().from(schema.pantryItems).where(and(eq(schema.pantryItems.householdId, householdId), eq(schema.pantryItems.canonicalId, canonicalId))))[0] : null;
  if (existing) {
    const [row] = await db.update(schema.pantryItems).set({ qty: input.qty ?? existing.qty, unit: input.unit ?? existing.unit, label, updatedAt: Date.now() }).where(eq(schema.pantryItems.id, existing.id)).returning();
    return row;
  }
  const [row] = await db.insert(schema.pantryItems).values({ id: newId(), householdId, canonicalId, label, qty: input.qty ?? null, unit: input.unit ?? (canonicalId ? CATALOG_BY_ID[canonicalId].baseUnit : null), addedBy: userId, updatedAt: Date.now() }).returning();
  return row;
}

export async function removePantryItem(householdId: string, id: string) {
  const db = await getDb();
  await db.delete(schema.pantryItems).where(and(eq(schema.pantryItems.id, id), eq(schema.pantryItems.householdId, householdId)));
}

/** Seed suggestions for onboarding: staples most households already own. */
export const PANTRY_QUICK_PICKS = CATALOG.filter((c) => c.pantryStaple && ["olive_oil", "cooking_oil", "spices", "sugar", "flour", "rice", "pasta", "soy_sauce", "condiments", "peanut_butter", "honey", "vinegar_dressing", "coffee", "butter", "garlic", "onions", "oats", "canned_beans", "canned_tomatoes", "chicken_broth"].includes(c.id)).map((c) => ({ id: c.id, name: c.name.split("(")[0].trim() }));

/** After a trip, pantry staples bought this week are remembered so next week's plan doesn't re-buy them. */
export async function rememberStaplesFromList(householdId: string, userId: string, listId: string) {
  const db = await getDb();
  const items = await db.select().from(schema.shoppingListItems).where(and(eq(schema.shoppingListItems.listId, listId), eq(schema.shoppingListItems.checked, true)));
  let added = 0;
  for (const it of items) {
    if (!it.canonicalId) continue;
    const c = CATALOG_BY_ID[it.canonicalId];
    if (!c?.pantryStaple || it.storeName === "Pantry") continue;
    await addPantryItem(householdId, userId, { label: c.name.split("(")[0].trim(), canonicalId: c.id, qty: null, unit: c.baseUnit });
    added++;
  }
  return added;
}
