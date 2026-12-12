import { describe, expect, it } from "vitest";
import { matchCanonical } from "@/lib/normalize/match";
import { CATALOG } from "@/data/catalog";
import { RAW_PROTEIN_KIND, READY_TO_EAT_PROTEIN } from "@/data/food-safety";

const idOf = (name: string) => matchCanonical(name)?.item.id ?? null;

describe("catalog coverage: real ad names that used to be skipped", () => {
  const cases: [string, string][] = [
    ["Pasturebird Boneless Skinless Chicken Breasts", "chicken_breast"],
    ["Fresh Thin Sliced Boneless Skinless Chicken Breast", "chicken_breast"],
    ["Frozen Poultry DRUMETTE CHICKEN WINGS", "chicken_wings"],
    ["USDA Choice Beef Boneless Flap Meat or Whole Picanha", "beef_steak"],
    ["Fresh Beef Flank Meat Chunk", "beef_steak"],
    ["USDA Inspected Fresh BEEF FAJITA", "beef_steak"],
    ["Painted Hills Boneless Beef Stir-Fry", "beef_steak"],
    ["Certified Angus Beef Eye Round Roast", "beef_chuck_roast"],
    ["USDA Inspected Fresh BEEF NECKBONES", "beef_stew_meat"],
    ["USDA Inspected Fresh PORK STEW", "pork_shoulder"],
    ["USDA Inspected Fresh COUNTRY RIBS", "pork_shoulder"],
    ["WHOLE PORK LEG", "pork_shoulder"],
    ["Espinazo de Puerco / Pork Neck Bone", "pork_shoulder"],
    ["Boneless Pork Top Loin Chops", "pork_chops"],
    ["Boneless Pork Top Loin", "pork_loin"],
    ["USDA Inspected Fresh BUTTERFLY CHOPS", "pork_chops"],
    ["Pork Belly", "pork_belly"],
    ["Fresh Bone-in Skin-on Pork Rib Belly", "pork_belly"],
    ["Maxwell BEEF POLISH", "sausage"],
    ["Wild-Caught Snow Crab Clusters", "crab"],
    ["Lump Crab Meat", "crab"],
    ["Wild Alaska golden king crab legs", "crab"],
    ["ACME SMOKED NOVA SALMON", "smoked_salmon"],
    ["NIXE canned pink salmon", "canned_salmon"],
    ["Valley Fresh Canned Chicken", "canned_chicken"],
    ["Oscar Mayer Turkey Bacon", "turkey_bacon"],
    ["SUGARDALE SPIRAL SLICED SMOKED HAM", "ham_whole"],
    ["Bone-In Berkshire Smoked Ham", "ham_whole"],
    ["Boar's Head Smokemaster Ham", "deli_ham"],
    ["Imperial Cooked Ham", "deli_ham"],
    ["Boar's Head Mesquite Turkey Breast", "deli_turkey"],
  ];
  it.each(cases)("%s -> %s", (name, id) => {
    expect(idOf(name)).toBe(id);
  });
});

describe("catalog coverage: things that must stay unmatched or separate", () => {
  it.each([
    "Kretschmar OVEN ROASTED CHICKEN BREAST",
    "Tofurky Ham style Roast & Glaze",
    "Rastelli's Carver Ham Meal with 4 Side Dishes (Serves 8) 13 lbs. Total",
    "TransOcean Lobster or Crab Flake",
    "Our own ready to cook crab boil",
    "Great American Imitation Crab Flakes",
  ])("%s is not priced as a raw or cooked protein it isn't", (name) => {
    const id = idOf(name);
    expect(["crab", "ham_whole", "chicken_breast", "deli_ham"]).not.toContain(id);
  });

  it("fresh ham never lands in the deli-ham price bucket", () => {
    expect(idOf("USDA Inspected Fresh HAM WITH SKIN")).toBe("pork_shoulder");
    expect(idOf("Sugardale Portion Ham")).toBe("ham_whole");
  });
});

describe("every protein in the catalog is classified for food safety", () => {
  it("has no unclassified animal-protein items", () => {
    const animal = CATALOG.filter((c) =>
      c.tags.some((t) => ["poultry", "pork", "beef", "lamb", "seafood"].includes(t)),
    ).filter((c) => c.category !== "Frozen");
    const missing = animal
      .filter((c) => !(c.id in RAW_PROTEIN_KIND) && !READY_TO_EAT_PROTEIN.has(c.id))
      .map((c) => c.id);
    expect(missing).toEqual([]);
  });
});
