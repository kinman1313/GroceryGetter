import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Trip } from "@/db/schema";
import { receiptLines, type ReceiptLine } from "@/lib/receipt";

export type ShareView = {
  trip: Trip; householdName: string; meals: { dayIndex: number; mealType: string; name: string; emoji: string }[]; headline: string; sub: string;
  /** What the trip bought, line by line, for the printed receipt. */
  lines: ReceiptLine[];
};

export async function tripBySlug(slug: string): Promise<ShareView | null> {
  const db = await getDb();
  const [trip] = await db.select().from(schema.trips).where(eq(schema.trips.shareSlug, slug));
  if (!trip || !trip.shareEnabled) return null;
  const [h] = await db.select().from(schema.households).where(eq(schema.households.id, trip.householdId));
  let meals: ShareView["meals"] = [];
  if (trip.planId) {
    const rows = await db.select({ dayIndex: schema.mealPlanSlots.dayIndex, mealType: schema.mealPlanSlots.mealType, name: schema.recipes.name, emoji: schema.recipes.emoji })
      .from(schema.mealPlanSlots).innerJoin(schema.recipes, eq(schema.recipes.id, schema.mealPlanSlots.recipeId)).where(eq(schema.mealPlanSlots.planId, trip.planId));
    meals = rows.sort((a, b) => a.dayIndex - b.dayIndex || ["breakfast", "lunch", "dinner", "snack"].indexOf(a.mealType) - ["breakfast", "lunch", "dinner", "snack"].indexOf(b.mealType));
  }
  const items = await db.select().from(schema.shoppingListItems).where(eq(schema.shoppingListItems.listId, trip.listId)).orderBy(schema.shoppingListItems.sortOrder);
  const lines = receiptLines(items);
  const people = trip.householdSize === 1 ? "myself" : `a family of ${trip.householdSize}`;
  const days = trip.mealCount ? Math.max(1, Math.round(trip.mealCount / 3)) : 7;
  const headline = trip.mealCount
    ? `I just bought ${days} days of groceries for ${people} for $${(trip.totalCents / 100).toFixed(2)}.`
    : `I just saved $${(trip.savingsCents / 100).toFixed(2)} on groceries with this week's circulars.`;
  const sub = trip.mealCount ? `Here is the exact meal plan. Saved $${(trip.savingsCents / 100).toFixed(2)} (${trip.retailCents ? Math.round((trip.savingsCents / trip.retailCents) * 100) : 0}%) vs regular prices${trip.storeNames.length ? ` at ${trip.storeNames.slice(0, 2).join(" & ")}` : ""}.` : `${trip.itemCount} items${trip.storeNames.length ? ` from ${trip.storeNames.slice(0, 2).join(" & ")}` : ""}.`;
  return { trip, householdName: h?.name ?? "A GroceryGetter household", meals, headline, sub, lines };
}

export async function setShareEnabled(householdId: string, tripId: string, enabled: boolean) {
  const db = await getDb();
  await db.update(schema.trips).set({ shareEnabled: enabled }).where(eq(schema.trips.id, tripId));
  const [t] = await db.select().from(schema.trips).where(eq(schema.trips.id, tripId));
  if (!t || t.householdId !== householdId) throw new Error("Trip not found");
  return t;
}

export async function recentTrips(householdId: string, limit = 10) {
  const db = await getDb();
  return db.select().from(schema.trips).where(eq(schema.trips.householdId, householdId)).orderBy(desc(schema.trips.completedAt)).limit(limit);
}
