import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A throwaway local database with sample ads, set before the app modules read the environment.
const dir = mkdtempSync(path.join(tmpdir(), "gg-allergen-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
process.env.DEAL_SOURCE_MODE = "demo";
delete process.env.VERCEL_ENV;
delete process.env.ALLOW_DEMO_DEALS;
process.env.DISABLE_AI = "1";

const { getDb, schema } = await import("@/db");
const { eq } = await import("drizzle-orm");
const { runIngestion } = await import("@/lib/ingest/pipeline");
const { generateMealPlan, loadActiveDeals, loadCatalog, loadRecipes } = await import("@/lib/planner");
const { activePlan, createPlanForViewer, repairPlanAllergens, safeActivePlan, swapSlot, householdAllergens } = await import("@/lib/services/plan");
const { updateProfile } = await import("@/lib/services/profile");
const { storesNear } = await import("@/lib/ingest/stores");
const { queryDeals } = await import("@/lib/services/deals");
const { recipeSafeFor } = await import("@/lib/planner/solver");
const { productHasAllergen } = await import("@/data/allergens");

const ZIP = "60614";
const H = "h_allergy";
const base = { days: 7, mealsPerDay: 3, householdSize: 2, budgetCents: 14000, dietTags: ["pescatarian"], allergens: [] as string[], dislikes: [], macroTargets: null, maxStores: 2, maxPrepMinutes: 45, radiusMiles: 5, zip: ZIP, leftoverNight: false, weekendSpecials: true };

async function addMember(id: string, allergens: string[]) {
  const db = await getDb();
  await db.insert(schema.users).values({ id, email: `${id}@example.com`, passwordHash: "x", name: id, householdId: H });
  await db.insert(schema.householdMembers).values({ householdId: H, userId: id, role: id === "u_kevin" ? "owner" : "member" });
  await db.insert(schema.profiles).values({ userId: id, zip: ZIP, allergens, dietTags: ["pescatarian"], onboarded: true });
}

/** Builds the situation Kevin hit: a plan made before the allergy was saved, with fish on it. */
async function planWithFish() {
  const { planId } = await generateMealPlan({ householdId: H, userId: "u_kevin", useAi: false, seed: 3, constraints: { ...base }, pinned: [{ dayIndex: 1, mealType: "dinner", recipeId: "fish_and_chips" }, { dayIndex: 0, mealType: "lunch", recipeId: "tuna_melts" }] });
  const view = await activePlan(H);
  expect(view!.plan.id).toBe(planId);
  expect(view!.slots.map((s) => s.recipeId)).toEqual(expect.arrayContaining(["fish_and_chips", "tuna_melts"]));
  return view!;
}

async function expectNoFish() {
  const [catalog, recipes] = await Promise.all([loadCatalog(), loadRecipes()]);
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const view = await activePlan(H);
  for (const s of view!.slots) expect(recipeSafeFor(byId.get(s.recipeId)!, ["fish"], catalog), s.recipeId).toBe(true);
  const db = await getDb();
  const items = await db.select().from(schema.shoppingListItems).where(eq(schema.shoppingListItems.listId, view!.plan.listId!));
  for (const i of items) if (i.canonicalId) expect(productHasAllergen(catalog[i.canonicalId], "fish"), i.label).toBe(false);
  return view!;
}

beforeAll(async () => {
  const db = await getDb();
  await db.insert(schema.zipCache).values({ zip: ZIP, lat: 41.9227, lng: -87.6533, city: "Chicago", state: "IL", fetchedAt: Date.now() });
  const run = await runIngestion({ zip: ZIP, trigger: "cli", sources: ["demo"] });
  expect(run.dealsUpserted).toBeGreaterThan(50);
  await db.insert(schema.households).values({ id: H, name: "Allergy home", inviteCode: "ALLERGY1", ownerId: "u_kevin" });
  await addMember("u_kevin", []);
}, 60000);

describe("an allergy saved after the plan was made", () => {
  it("swaps the fish meals out and rebuilds the list without fish", async () => {
    await planWithFish();
    await updateProfile("u_kevin", { allergens: ["fish"] });
    const r = await repairPlanAllergens(H, "u_kevin");
    expect(r.replaced.map((x) => x.from)).toEqual(expect.arrayContaining(["fish_and_chips", "tuna_melts"]));
    const view = await expectNoFish();
    // The allergy is saved on the plan, so later swaps keep honouring it.
    expect(view.plan.constraints.allergens).toContain("fish");
    // Nothing left to fix the second time.
    expect(await repairPlanAllergens(H, "u_kevin")).toEqual({ replaced: [], removed: [] });
  });

  it("showing the plan repairs it too (safeActivePlan)", async () => {
    await updateProfile("u_kevin", { allergens: [] });
    await planWithFish();
    await updateProfile("u_kevin", { allergens: ["fish"] });
    const view = await safeActivePlan(H, "u_kevin");
    expect(view!.slots.map((s) => s.recipeId)).not.toContain("fish_and_chips");
    await expectNoFish();
  });

  it("a manual swap on an old plan never brings fish back, even with the plan's saved constraints out of date", async () => {
    await updateProfile("u_kevin", { allergens: [] });
    const view = await planWithFish();
    await updateProfile("u_kevin", { allergens: ["fish"] });
    const dinner = view.slots.find((s) => s.mealType === "dinner" && s.recipeId !== "fish_and_chips")!;
    for (let i = 0; i < 6; i++) {
      const after = await swapSlot(H, "u_kevin", dinner.id);
      const picked = after.slots.find((s) => s.id === dinner.id)!;
      expect(picked.recipe.dietTags, picked.recipeId).toContain("fish_free");
    }
    // Asking for a fish recipe by id is ignored too.
    const after = await swapSlot(H, "u_kevin", dinner.id, "baked_cod_potatoes");
    expect(after.slots.find((s) => s.id === dinner.id)!.recipeId).not.toBe("baked_cod_potatoes");
  });
});

describe("households", () => {
  it("a new plan avoids every member's allergies, not only the person who pressed the button", async () => {
    await updateProfile("u_kevin", { allergens: [] });
    await addMember("u_partner", ["fish", "nuts"]);
    expect(await householdAllergens(H)).toEqual(["fish", "nuts"]);
    const [kevin] = await (await getDb()).select().from(schema.profiles).where(eq(schema.profiles.userId, "u_kevin"));
    const res = await createPlanForViewer({ householdId: H, userId: "u_kevin", profile: kevin, useAi: false });
    const [catalog] = await Promise.all([loadCatalog()]);
    for (const s of res.result.slots) expect(recipeSafeFor(s.recipe, ["fish", "nuts"], catalog), s.recipe.id).toBe(true);
    const view = await activePlan(H);
    expect(view!.plan.constraints.allergens).toEqual(["fish", "nuts"]);
  });
});

describe("demo data on the live site", () => {
  afterEach(() => { delete process.env.ALLOW_DEMO_DEALS; });

  it("sample ads and stores are invisible when demo data is off, even though the rows exist", async () => {
    expect((await loadActiveDeals(ZIP)).length).toBeGreaterThan(0);
    process.env.ALLOW_DEMO_DEALS = "0";
    expect(await loadActiveDeals(ZIP)).toHaveLength(0);
    const near = await storesNear({ lat: 41.9227, lng: -87.6533 }, 5);
    expect(near.filter((s) => s.source === "demo")).toHaveLength(0);
  });

  it("refuses to write sample ads when demo data is off", async () => {
    process.env.ALLOW_DEMO_DEALS = "0";
    await expect(runIngestion({ zip: "60615", trigger: "cli", sources: ["demo"] })).rejects.toThrow(/disabled/);
  });

  it("the deals page shows none of them", async () => {
    process.env.ALLOW_DEMO_DEALS = "0";
    const db = await getDb();
    // Pretend the ads were just fetched so the page does not try a live pull in the test.
    const ctx = { zip: ZIP, center: { lat: 41.9227, lng: -87.6533, city: "Chicago", state: "IL" }, stores: [], chainSlugs: (await db.selectDistinct({ c: schema.deals.chainSlug }).from(schema.deals)).map((r) => r.c), live: false };
    expect((await queryDeals(ctx)).deals).toHaveLength(0);
  });
});
