import { describe, it, expect } from "vitest";
import { RECIPES } from "@/data/recipes";
import { getPublicRecipe } from "@/lib/public-recipes";
import { fmtRecipeQty, recipeTimeLabel, recipeTotalIso } from "@/lib/recipe-display";
import { TESTIMONIALS } from "@/data/testimonials";

describe("recipe display fixes", () => {
  it("shows overnight oats cinnamon as a pinch, not 0.05 ct", () => {
    const oats = getPublicRecipe("overnight_oats")!;
    const cinnamon = oats.ingredients.find((i) => i.id === "spices")!;
    expect(cinnamon.formattedQty).toBe("a pinch");
    expect(cinnamon.formattedQty).not.toMatch(/ct/);
    expect(fmtRecipeQty(0.05, "ct", "spices")).toBe("a pinch");
  });

  it("counts overnight chill in the Berry Overnight Oats time label", () => {
    const spec = RECIPES.find((r) => r.id === "overnight_oats")!;
    expect(spec.restLabel).toBe("overnight chill");
    expect(spec.restMinutes).toBe(480);
    const pub = getPublicRecipe("overnight_oats")!;
    expect(pub.timeLabel).toBe("10 min + overnight chill");
    expect(recipeTimeLabel({ prepMinutes: 10, cookMinutes: 0, restLabel: "overnight chill" })).toBe("10 min + overnight chill");
    expect(recipeTotalIso({ prepMinutes: 10, cookMinutes: 0, restMinutes: 480 })).toBe("PT8H10M");
  });

  it("ships no fabricated testimonials", () => {
    expect(TESTIMONIALS).toEqual([]);
  });
});
