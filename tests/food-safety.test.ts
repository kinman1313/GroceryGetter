import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { RECIPES } from "@/data/recipes";
import { CATALOG } from "@/data/catalog";
import { RAW_PROTEIN_KIND, READY_TO_EAT_PROTEIN, SAFE_MIN_F, donenessTempsIn, foodSafetyStep, safetyKindsFor, strictestMinF, withFoodSafety } from "@/data/food-safety";

const required = (r: (typeof RECIPES)[number]) => safetyKindsFor(r.ingredients.filter((i) => !i.optional).map((i) => i.id));
const text = (r: (typeof RECIPES)[number]) => r.instructions.join(" ");

describe("recipe food safety (USDA safe minimum internal temperatures)", () => {
  it("withdraws the 120°F prime rib: it now cooks to 145°F and rests at least 3 minutes", () => {
    const prime = RECIPES.find((r) => r.id === "prime_rib_roast")!;
    const t = text(prime);
    expect(t).not.toMatch(/\b1[0-3]\d\s*°\s*F\s+inside/);
    expect(donenessTempsIn(t).filter((n) => n < 145)).toEqual([]);
    expect(t).toMatch(/food thermometer[^.]*145°F/);
    expect(t).toMatch(/at least 3 minutes/);
    expect(t).toMatch(/Do not pull it at a lower temperature/);
  });

  it("never tells a cook to stop below the safe minimum, in any recipe", () => {
    for (const r of RECIPES) {
      const kinds = required(r);
      if (!kinds.length) continue;
      const poultryOnly = kinds.every((k) => k === "poultry");
      const floor = poultryOnly ? SAFE_MIN_F.poultry : 145;
      for (const n of donenessTempsIn(text(r))) expect(n, `${r.id} stops at ${n}°F`).toBeGreaterThanOrEqual(floor);
    }
  });

  it("has no doneness by color or 'rare' wording that skips a thermometer", () => {
    for (const r of RECIPES) expect(text(r), r.id).not.toMatch(/\b(medium[- ]rare|rare|runny)\b/i);
  });

  it("ends every recipe with raw meat, poultry or fish with a verify-the-temperature step", () => {
    let checked = 0;
    for (const r of RECIPES) {
      const kinds = required(r);
      if (!kinds.length) continue;
      checked++;
      const last = r.instructions[r.instructions.length - 1];
      expect(last, r.id).toMatch(/^Food safety: confirm the final temperature with a food thermometer/);
      for (const k of kinds) {
        if (k === "shrimp") expect(last, r.id).toMatch(/pearly and opaque/);
        else expect(last, `${r.id} ${k}`).toContain(`${SAFE_MIN_F[k]}°F`);
      }
      if (kinds.includes("cut")) expect(last, r.id).toMatch(/rest at least 3 minutes/);
      expect(r.instructions.filter((s) => s.startsWith("Food safety:")).length, r.id).toBe(1);
      if (!kinds.includes("ground")) expect(last, r.id).not.toContain("160°F");
      if (!kinds.includes("poultry")) expect(last, r.id).not.toContain("165°F");
    }
    expect(checked).toBeGreaterThan(60);
  });

  it("leaves meatless recipes without a meat safety step", () => {
    const veg = RECIPES.filter((r) => !required(r).length);
    expect(veg.length).toBeGreaterThan(20);
    for (const r of veg) expect(text(r)).not.toContain("Food safety:");
  });

  it("covers every meat, poultry and fish product in the catalog (a new raw item cannot skip the safety step)", () => {
    for (const c of CATALOG.filter((x) => x.category === "Meat & Seafood" || (x.category === "Deli" && x.tags.includes("protein")))) {
      expect(RAW_PROTEIN_KIND[c.id] || READY_TO_EAT_PROTEIN.has(c.id), `${c.id} is neither a raw-protein kind nor ready-to-eat`).toBeTruthy();
    }
    for (const id of Object.keys(RAW_PROTEIN_KIND)) expect(CATALOG.some((c) => c.id === id), id).toBe(true);
  });

  it("is idempotent and strictest-wins", () => {
    const r = RECIPES.find((x) => x.id === "prime_rib_roast")!;
    expect(withFoodSafety(r)).toBe(r);
    expect(strictestMinF(["cut", "poultry"])).toBe(165);
    expect(strictestMinF([])).toBeNull();
    expect(foodSafetyStep([])).toBeNull();
  });

  it("reads doneness temperatures but not oven temperatures", () => {
    expect(donenessTempsIn("Roast at 450°F 20 minutes, then 325°F until a food thermometer in the thickest part reads 145°F.")).toContain(145);
    expect(donenessTempsIn("Bake at 400°F for 20 minutes.")).toEqual([]);
    expect(donenessTempsIn("roast until 120°F inside")).toContain(120);
    expect(donenessTempsIn("Sear filets to 130°F for medium-rare")).toContain(130);
  });

  it("the seed was bumped so existing databases pick up the fixed instructions", () => {
    const v = Number(/SEED_VERSION = (\d+)/.exec(fs.readFileSync("src/db/seed.ts", "utf8"))?.[1]);
    expect(v).toBeGreaterThanOrEqual(8);
  });
});
