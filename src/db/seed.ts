import { eq, sql } from "drizzle-orm";
import type { DB } from "./index";
import { canonicalProducts, recipes, recipeIngredients, events } from "./schema";
import { CATALOG, CATALOG_BY_ID } from "@/data/catalog";
import { RECIPES, deriveRecipeTags } from "@/data/recipes";
import { recipeMacros, scaleMacros } from "@/lib/nutrition";
import { micros } from "@/lib/money";

/** Bump when catalog/recipes change shape so existing databases get refreshed. */
export const SEED_VERSION = 10;
const SEED_EVENT = "seed.catalog";

let seededPromise: Promise<void> | null = null;

/** Idempotently upserts the canonical catalog + recipe library. Safe to call on every boot. */
export function ensureSeeded(db: DB): Promise<void> {
  if (!seededPromise) {
    const p = seedCatalog(db).then(() => undefined).catch((e) => { seededPromise = null; throw e; });
    seededPromise = p;
  }
  return seededPromise;
}

export async function seedCatalog(db: DB, force = false): Promise<{ products: number; recipes: number; skipped: boolean }> {
  const [marker] = await db.select().from(events).where(eq(events.name, SEED_EVENT)).limit(1);
  const [{ count: productCount }] = await db.select({ count: sql<number>`count(*)` }).from(canonicalProducts);
  const currentVersion = Number((marker?.props as { version?: number } | undefined)?.version ?? 0);
  if (!force && currentVersion >= SEED_VERSION && productCount >= CATALOG.length) {
    return { products: 0, recipes: 0, skipped: true };
  }

  await db.transaction(async (tx) => {
    for (const c of CATALOG) {
      const row = {
        id: c.id,
        name: c.name,
        category: c.category,
        aisle: c.aisle,
        baseUnit: c.baseUnit,
        typicalPackageQty: c.typicalPackageQty,
        baselinePricePerUnitMicros: micros(c.baselinePricePerUnit),
        nutritionPer100g: c.nutritionPer100g,
        gramsPerBaseUnit: c.gramsPerBaseUnit,
        synonyms: c.synonyms,
        excludeTerms: c.excludeTerms,
        tags: c.tags,
        pantryStaple: c.pantryStaple,
        shelfLifeDays: c.shelfLifeDays,
      };
      await tx.insert(canonicalProducts).values(row).onConflictDoUpdate({ target: canonicalProducts.id, set: row });
    }
    for (const r of RECIPES) {
      const perServing = scaleMacros(recipeMacros(r.ingredients, CATALOG_BY_ID), 1 / r.servings);
      const dietTags = deriveRecipeTags(r, CATALOG_BY_ID, perServing);
      const row = {
        id: r.id,
        name: r.name,
        description: r.description,
        cuisine: r.cuisine,
        mealType: r.mealType,
        servings: r.servings,
        prepMinutes: r.prepMinutes,
        cookMinutes: r.cookMinutes,
        instructions: r.instructions,
        dietTags,
        emoji: r.emoji,
        source: "library" as const,
        createdBy: null,
      };
      await tx.insert(recipes).values(row).onConflictDoUpdate({ target: recipes.id, set: row });
      await tx.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, r.id));
      for (const ing of r.ingredients) {
        if (!CATALOG_BY_ID[ing.id]) throw new Error(`Recipe ${r.id} references unknown catalog item ${ing.id}`);
        await tx.insert(recipeIngredients).values({ id: `${r.id}:${ing.id}`, recipeId: r.id, canonicalId: ing.id, qty: ing.qty, optional: Boolean(ing.optional), note: ing.note ?? null });
      }
    }
    if (marker) await tx.update(events).set({ props: { version: SEED_VERSION } }).where(eq(events.id, marker.id));
    else await tx.insert(events).values({ id: `seed:${SEED_EVENT}`, userId: null, name: SEED_EVENT, props: { version: SEED_VERSION } });
  });
  return { products: CATALOG.length, recipes: RECIPES.length, skipped: false };
}
