import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { CATALOG_BY_ID } from "@/data/catalog";
import { newId } from "@/lib/ids";
import { UserError } from "./users";

export const SponsorshipInput = z.object({
  sponsorName: z.string().trim().min(1).max(80),
  brand: z.string().trim().min(1).max(80),
  canonicalId: z.string().refine((id) => Boolean(CATALOG_BY_ID[id]), "Unknown catalog product"),
  boostWeight: z.number().min(0).max(0.5).default(0.15),
  maxPricePremiumPct: z.number().min(0).max(0.25).default(0.05),
  cpmCents: z.number().int().min(0).max(100000).default(0),
  startsAt: z.number().int(),
  endsAt: z.number().int(),
  active: z.boolean().default(true),
});

export async function listSponsorships() {
  const db = await getDb();
  return db.select().from(schema.sponsorships).orderBy(desc(schema.sponsorships.createdAt));
}

export async function createSponsorship(input: z.infer<typeof SponsorshipInput>) {
  if (input.endsAt <= input.startsAt) throw new UserError(400, "End must be after start");
  const db = await getDb();
  const [row] = await db.insert(schema.sponsorships).values({ id: newId(), ...input }).returning();
  return row;
}

export async function updateSponsorship(id: string, patch: Partial<z.infer<typeof SponsorshipInput>>) {
  const db = await getDb();
  const [row] = await db.update(schema.sponsorships).set(patch).where(eq(schema.sponsorships.id, id)).returning();
  if (!row) throw new UserError(404, "Sponsorship not found");
  return row;
}

export async function deleteSponsorship(id: string) {
  const db = await getDb();
  await db.delete(schema.sponsorships).where(eq(schema.sponsorships.id, id));
}

/** Count an impression each time a sponsored product lands on a generated list. */
export async function recordImpressions(ids: string[]) {
  if (!ids.length) return;
  const db = await getDb();
  for (const id of new Set(ids)) await db.update(schema.sponsorships).set({ impressions: sql`${schema.sponsorships.impressions} + 1` }).where(eq(schema.sponsorships.id, id));
}
