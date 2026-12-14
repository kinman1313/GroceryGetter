import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { matchCanonical, dealNameFitsProduct } from "@/lib/normalize/match";
import { itemSpecies, segmentAt, speciesConflict, speciesIn } from "@/lib/normalize/species";
import { bestDealsByChain, buildPriceIndex } from "@/lib/planner/pricing";
import { buildShoppingList, reconcileShoppingList } from "@/lib/planner/list";
import { solvePlan } from "@/lib/planner/solver";
import type { PlanConstraints } from "@/db/schema";
import type { PlanDeal, PlanStore } from "@/lib/planner/types";
import { staticCatalog, staticRecipes, demoMarket } from "./helpers";

const idOf = (n: string) => matchCanonical(n)?.item.id ?? null;

describe("species guard: one animal is never filed as another", () => {
  it("files pork steaks under pork, not beef", () => {
    expect(idOf("SEASONED PORK STEAKS")).toBe("pork_shoulder");
    expect(idOf("Fresh Pork Blade Steak Family Pack")).toBe("pork_shoulder");
    expect(idOf("Pork Steaks, Value Pack")).toBe("pork_shoulder");
  });
  it("does not call fish steaks or ham steaks beef", () => {
    expect(idOf("Wild Caught Yellowfin Ahi Tuna Steak")).not.toBe("beef_steak");
    expect(idOf("Salmon Steaks")).not.toBe("beef_steak");
    expect(idOf("Fully Cooked Ham Steak")).not.toBe("beef_steak");
  });
  it("still matches real beef steaks, with or without the word beef", () => {
    expect(idOf("USDA Choice Beef New York Strip Steaks")).toBe("beef_steak");
    expect(idOf("Boneless Ribeye Steak")).toBe("beef_steak");
    expect(idOf("Beef Standing Rib Roast (Prime Rib)")).toBe("beef_steak");
    expect(idOf("Bone-In Prime Rib Roast")).toBe("beef_steak");
  });
  it("reads each product mention on its own: 'Ribeye Steak or Pork Chops' keeps the beef steak", () => {
    expect(idOf("Ribeye Steak or Pork Chops")).toBe("beef_steak");
    expect(idOf("Boneless Pork Chops")).toBe("pork_chops");
    expect(segmentAt("ribeye steak or pork chops", 20)).toBe("pork chops");
    expect(segmentAt("ribeye steak or pork chops", 0)).toBe("ribeye steak");
  });
  it("keeps poultry, pork and beef products in their own species", () => {
    expect(idOf("Turkey Sausage Links")).toBe("chicken_sausage");
    expect(idOf("Pork Sausage Roll")).toBe("sausage");
    expect(idOf("Ground Pork")).toBe("ground_pork");
    expect(idOf("Ground Beef 80/20 Chuck")).toBe("ground_beef");
  });
  it("does not lose products sold in every species: beef sausage, chicken franks and mixed links still match", () => {
    expect(idOf("Garcia Beef Sausage")).toBe("sausage");
    expect(idOf("Gwaltney Chicken Franks")).toBe("hot_dogs");
    expect(idOf("Moo and Oink Pork, Turkey or Beef Sausage Links")).toBe("sausage");
    expect(idOf("Parker House Regular or Chicken Polish Sausage")).toBe("sausage");
  });
  it("keeps mixed products that name the product's own animal: beef and pork meatballs", () => {
    expect(idOf("Bella's Beef & Pork Meatballs")).not.toBeNull();
  });
  it("matches pork riblets and Spanish pork rib names as pork ribs", () => {
    expect(idOf("Costilla de Puerco Fresh Pork Riblets")).toBe("pork_ribs");
  });
  it("species helpers", () => {
    expect([...speciesIn("seasoned pork steaks")]).toEqual(["pork"]);
    expect(speciesConflict("pork steaks", ["protein", "beef"])).toBe(true);
    expect(speciesConflict("new york strip steaks", ["protein", "beef"])).toBe(false);
    expect(speciesConflict("pork steaks", ["vegetable"])).toBe(false);
    expect([...itemSpecies(["protein", "poultry", "by_weight"])]).toEqual(["poultry"]);
    expect(speciesIn("hamburger buns").has("pork")).toBe(false);
  });
  it("across the whole real flyer corpus no single-product ad is matched to a different animal", () => {
    const raw: { n: string }[] = JSON.parse(fs.readFileSync("tests/fixtures/flipp-corpus.json", "utf8"));
    let matched = 0;
    const conflicts: string[] = [];
    for (const row of raw) {
      if (!row.n) continue;
      const m = matchCanonical(row.n);
      if (!m) continue;
      matched++;
      const seen = speciesIn(row.n.toLowerCase());
      const own = itemSpecies(m.item.tags);
      if (own.size && seen.size && ![...seen].some((s) => own.has(s)) && !/(,| or | and | & |\/)/i.test(row.n)) conflicts.push(`${row.n} -> ${m.item.id}`);
    }
    expect(matched).toBeGreaterThan(1500);
    expect(conflicts).toEqual([]);
  });
});

describe("stored ads matched before the guard are caught at plan time", () => {
  const catalog = staticCatalog();
  const recipes = staticRecipes();
  const { deals, stores } = demoMarket("60614");
  const base: PlanConstraints = { days: 7, mealsPerDay: 3, householdSize: 4, budgetCents: 17500, dietTags: [], allergens: [], dislikes: [], macroTargets: { calories: 2100, proteinG: 120, carbsG: 230, fatG: 70 }, maxStores: 2, maxPrepMinutes: 45, radiusMiles: 8, zip: "60614" };
  const porkAsBeef = (): PlanDeal => ({ ...deals[0], id: "bad-pork-steak", source: "flipp", chainSlug: stores[0].chainSlug, chainName: stores[0].chainName, canonicalId: "beef_steak", rawName: "Seasoned Pork Steaks", dealType: "per_lb", priceCents: 199, packageQty: 16, packageUnit: "oz", pricePerUnitMicros: Math.round(catalog.beef_steak.baselinePricePerUnitMicros * 0.2), discountPct: 0.8, qtyRequired: 1, matchConfidence: 0.75, status: "active", originalPriceCents: null, historyRegularCents: null });

  it("dealNameFitsProduct rejects pork under beef and accepts the right food", () => {
    expect(dealNameFitsProduct("Seasoned Pork Steaks", "beef_steak")).toBe(false);
    expect(dealNameFitsProduct("USDA Choice Beef New York Strip", "beef_steak")).toBe(true);
    expect(dealNameFitsProduct("Seasoned Pork Steaks", "pork_shoulder")).toBe(true);
    expect(dealNameFitsProduct("Anything", "no_such_product")).toBe(true);
    expect(dealNameFitsProduct("Honeycrisp Apples", "apples")).toBe(true);
  });

  it("never prices a beef dinner with a pork steak ad, even if the row was stored as beef", () => {
    const bad = porkAsBeef();
    const byChain = bestDealsByChain([...deals.filter((d) => d.canonicalId !== "beef_steak"), bad]);
    expect(byChain.get(bad.chainSlug)?.get("beef_steak")).toBeUndefined();
    const idx = buildPriceIndex(catalog, stores, byChain, []);
    expect(idx.beef_steak.deal).toBeNull();
    expect(idx.beef_steak.pricePerUnitMicros).toBe(catalog.beef_steak.baselinePricePerUnitMicros);
  });

  it("a plan built with that bad row lists beef at a beef price, and the list reconciles with the menu", () => {
    const bad = porkAsBeef();
    const all = [...deals, bad];
    const res = solvePlan({ constraints: base, catalog, recipes, deals: all, stores, pantry: {}, sponsorships: [], seed: 11 });
    expect(reconcileShoppingList(res.slots, res.list, catalog, {}, new Map(all.map((d) => [d.id, d.rawName])))).toEqual([]);
    for (const l of res.list) expect(l.dealId, l.label).not.toBe("bad-pork-steak");
  });

  it("reconciliation flags a missing line, a short quantity, and a wrong-food ad", () => {
    const res = solvePlan({ constraints: base, catalog, recipes, deals, stores, pantry: {}, sponsorships: [], seed: 3 });
    const names = new Map(deals.map((d) => [d.id, d.rawName]));
    expect(reconcileShoppingList(res.slots, res.list, catalog, {}, names)).toEqual([]);
    const victim = res.list.find((l) => !l.fromPantry && (l.baseQty ?? 0) > 0)!;
    expect(reconcileShoppingList(res.slots, res.list.filter((l) => l !== victim), catalog, {}, names).some((p) => p.canonicalId === victim.canonicalId)).toBe(true);
    const short = res.list.map((l) => (l === victim ? { ...l, baseQty: (l.baseQty ?? 0) * 0.5 } : l));
    expect(reconcileShoppingList(res.slots, short, catalog, {}, names).some((p) => p.canonicalId === victim.canonicalId && /needs/.test(p.reason))).toBe(true);
    const beefLine = { ...victim, canonicalId: "beef_steak", dealId: "x" };
    const wrong = res.list.map((l) => (l === victim ? beefLine : l));
    expect(reconcileShoppingList(res.slots, wrong, catalog, {}, new Map(names).set("x", "Seasoned Pork Steaks")).some((p) => /different food/.test(p.reason))).toBe(true);
  });

  it("every purchased line reports its quantity", () => {
    const res = solvePlan({ constraints: base, catalog, recipes, deals, stores, pantry: {}, sponsorships: [], seed: 5 });
    const list = buildShoppingList(res.slots, catalog, buildPriceIndex(catalog, res.stores, bestDealsByChain(deals), []), {}, res.stores);
    for (const l of list.filter((x) => !x.fromPantry)) expect(l.baseQty, l.label).toBeGreaterThan(0);
  });
});

describe("a store known only by ZIP never counts as 0 miles", () => {
  const catalog = staticCatalog();
  const recipes = staticRecipes();
  const { deals, stores } = demoMarket("60614");
  const base: PlanConstraints = { days: 7, mealsPerDay: 3, householdSize: 4, budgetCents: 17500, dietTags: [], allergens: [], dislikes: [], macroTargets: { calories: 2100, proteinG: 120, carbsG: 230, fatG: 70 }, maxStores: 3, maxPrepMinutes: 45, radiusMiles: 8, zip: "60614" };

  it("names unlocated stores and leaves their miles out of the measured trip", () => {
    const exact = stores.map((s) => ({ ...s, locationPrecision: "exact" as const }));
    const fiesta: PlanStore = { ...exact[0], id: "fiesta", name: "Fiesta Mart (near 60614)", chainSlug: "fiesta", chainName: "Fiesta", distanceMiles: 0, locationPrecision: "zip_centroid" };
    const a = solvePlan({ constraints: base, catalog, recipes, deals, stores: exact, pantry: {}, sponsorships: [], seed: 2 });
    expect(a.unlocatedStoreNames).toEqual([]);
    const moved = deals.map((d, i) => (i % 2 === 0 ? { ...d, chainSlug: "fiesta", chainName: "Fiesta" } : d));
    const b = solvePlan({ constraints: base, catalog, recipes, deals: moved, stores: [...exact, fiesta], pantry: {}, sponsorships: [], seed: 2 });
    const measured = b.stores.filter((s) => s.locationPrecision === "exact").reduce((t, s) => t + s.distanceMiles * 2, 0);
    expect(b.travelMiles).toBeCloseTo(Math.round(measured * 10) / 10, 5);
    expect(b.unlocatedStoreNames).toEqual(b.stores.filter((s) => s.locationPrecision !== "exact").map((s) => s.name));
  });
});

describe("cash total", () => {
  it("is the sum of the list, which is what the plan headlines as the amount due", () => {
    const catalog = staticCatalog();
    const { deals, stores } = demoMarket("60614");
    const base: PlanConstraints = { days: 7, mealsPerDay: 3, householdSize: 4, budgetCents: 17500, dietTags: [], allergens: [], dislikes: [], macroTargets: { calories: 2100, proteinG: 120, carbsG: 230, fatG: 70 }, maxStores: 2, maxPrepMinutes: 45, radiusMiles: 8, zip: "60614" };
    const res = solvePlan({ constraints: base, catalog, recipes: staticRecipes(), deals, stores, pantry: {}, sponsorships: [], seed: 9 });
    expect(res.weeklyCents).toBeLessThanOrEqual(base.budgetCents);
    expect(res.totalCents).toBe(res.list.reduce((s, l) => s + l.estPriceCents, 0));
  });
});

describe("a protein in the name is never filed as the cheese or biscuit on it", () => {
  it("files Cheddar Bay Biscuit Cod as fish and Cheddar Bay Biscuit Shrimp as shrimp, not cheddar", async () => {
    expect(idOf("Red Lobster Cheddar Bay Biscuit Cod, 11.6 ounces")).toBe("cod");
    expect(idOf("Red Lobster Cheddar Bay Biscuit Shrimp Scampi")).toBe("shrimp");
  });
  it("does not call the biscuit or its mix cheese either", () => {
    expect(idOf("Red Lobster Cheddar Bay Biscuit Mix")).not.toBe("cheddar");
    expect(idOf("Cheddar Bay Biscuit")).not.toBe("cheddar");
  });
  it("still files real cheese as cheese, and cheese-stuffed meat as meat", () => {
    expect(idOf("Kraft Sharp Cheddar Cheese")).toBe("cheddar");
    expect(idOf("Tillamook Sharp Cheddar, 8 oz")).toBe("cheddar");
    expect(idOf("Cheddar Brats")).toBe("sausage");
  });
  it("keeps these items off a fish or shellfish household's plan by name, whatever they match", async () => {
    const { dealUnsafeFor } = await import("@/data/allergens");
    for (const n of ["Red Lobster Cheddar Bay Biscuit Cod, 11.6 ounces", "Red Lobster Cheddar Bay Biscuit Shrimp Scampi"]) expect(dealUnsafeFor(n, ["fish"])).toBe(true);
  });
});

describe("broth and vegetarian diets", () => {
  it("keeps meat broth and vegetable broth as separate products", () => {
    expect(idOf("Swanson Vegetable Broth, 32 oz")).toBe("vegetable_broth");
    expect(idOf("Kitchen Basics Unsalted Vegetable Stock")).toBe("vegetable_broth");
    expect(idOf("Swanson Chicken Broth, 32 oz")).toBe("chicken_broth");
    expect(idOf("Swanson Beef Bone Broth")).toBe("chicken_broth");
    expect(idOf("Swanson Broth")).toBe("chicken_broth"); // unlabeled broth is treated as meat-based, never as vegetarian
  });
  it("never lets a vegetarian or vegan recipe carry meat broth, and the meat broth item is poultry-tagged", async () => {
    const { RECIPES, deriveRecipeTags } = await import("@/data/recipes");
    const cat = staticCatalog() as unknown as Record<string, { id: string; tags: string[] }>;
    const byId = Object.fromEntries(Object.values(cat).map((c) => [c.id, c]));
    expect(byId["chicken_broth"].tags).toContain("poultry");
    expect(byId["vegetable_broth"].tags).toContain("vegetarian");
    const offenders: string[] = [];
    for (const r of RECIPES) {
      const tags = deriveRecipeTags(r, byId);
      if (!tags.includes("vegetarian")) continue;
      if (r.ingredients.some((x) => x.id === "chicken_broth")) offenders.push(r.id);
    }
    expect(offenders).toEqual([]);
  });
});
