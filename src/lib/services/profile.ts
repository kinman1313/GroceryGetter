import { COOKING_STYLE_IDS, COOKING_SKILL_IDS, ADVENTUROUSNESS_IDS } from "@/lib/planner/cooking-prefs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type { Profile } from "@/db/schema";
import { DIET_OPTIONS, ALLERGEN_OPTIONS } from "@/data/recipes";
import { UserError } from "./users";
import { track } from "./events";

export const ProfileInput = z.object({
  zip: z.string().regex(/^\d{5}$/, "Enter a 5-digit US ZIP code").optional(),
  radiusMiles: z.number().min(1).max(25).optional(),
  householdSize: z.number().int().min(1).max(12).optional(),
  weeklyBudgetCents: z.number().int().min(1000).max(200000).optional(),
  dietTags: z.array(z.enum(DIET_OPTIONS.map((d) => d.id) as [string, ...string[]])).optional(),
  allergens: z.array(z.enum(ALLERGEN_OPTIONS.map((d) => d.id) as [string, ...string[]])).optional(),
  dislikes: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  macroTargets: z.object({ calories: z.number().min(800).max(6000), proteinG: z.number().min(10).max(400), carbsG: z.number().min(0).max(800), fatG: z.number().min(10).max(300) }).nullable().optional(),
  mealsPerDay: z.number().int().min(1).max(4).optional(),
  maxStores: z.number().int().min(1).max(4).optional(),
  maxPrepMinutes: z.number().int().min(10).max(180).optional(),
  leftoverNight: z.boolean().optional(),
  weekendSpecials: z.boolean().optional(),
  hardCap: z.boolean().optional(),
  cuisinePrefs: z.array(z.enum(COOKING_STYLE_IDS)).max(8).optional(),
  cookingSkill: z.enum(COOKING_SKILL_IDS).optional(),
  adventurousness: z.enum(ADVENTUROUSNESS_IDS).optional(),
  excludedStoreIds: z.array(z.string()).max(50).optional(),
  weeklyDigestOptIn: z.boolean().optional(),
  onboarded: z.boolean().optional(),
});
export type ProfileInputT = z.infer<typeof ProfileInput>;

export async function updateProfile(userId: string, patch: ProfileInputT): Promise<{ profile: Profile; zipChanged: boolean }> {
  const db = await getDb();
  const [before] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
  if (!before) throw new UserError(404, "Profile not found");
  const zipChanged = Boolean(patch.zip && patch.zip !== before.zip);
  const set: Partial<Profile> = { ...patch, updatedAt: Date.now() } as Partial<Profile>;
  if (zipChanged) { set.lat = null; set.lng = null; set.city = null; set.state = null; }
  await db.update(schema.profiles).set(set).where(eq(schema.profiles.userId, userId));
  const [profile] = await db.select().from(schema.profiles).where(eq(schema.profiles.userId, userId));
  if (patch.onboarded && !before.onboarded) await track(userId, "user.onboarded", { zip: profile.zip, householdSize: profile.householdSize, budget: profile.weeklyBudgetCents });
  return { profile, zipChanged };
}

export async function setProfileLocation(userId: string, loc: { lat: number; lng: number; city: string | null; state: string | null }) {
  const db = await getDb();
  await db.update(schema.profiles).set({ ...loc, updatedAt: Date.now() }).where(eq(schema.profiles.userId, userId));
}
