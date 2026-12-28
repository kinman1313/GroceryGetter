import { adventurousnessLabel, skillLabel, styleLabel } from "./cooking-prefs";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { env } from "@/lib/env";
import type { PlanInput, PlanResult, PlannedSlot } from "./types";
import { leftoverNightDay } from "./solver";
import { lineOnSale } from "./list";

/**
 * Claude layer on top of the deterministic solver. The solver guarantees feasibility (budget,
 * stores, macros, allergens); Claude reviews the week like a chef + frugal dietitian, suggests
 * bounded swaps from the solver's own candidate lists, and writes the human-facing narrative.
 * Every suggestion is re-validated by code; on any failure we fall back to the solver output.
 */
const Output = z.object({
  explanation: z.string().describe("3-5 sentences for the shopper: what the week looks like, why it is cheap, what to cook first."),
  tips: z.array(z.string()).min(2).max(5).describe("Short actionable tips: coupons, loyalty cards, prep order, leftovers."),
  swaps: z.array(z.object({
    dayIndex: z.number().int().min(0).max(6),
    mealType: z.string(),
    recipeId: z.string().describe("Must be one of the alternative ids listed for that slot."),
    reason: z.string(),
  })).max(6).describe("Only propose a swap when it clearly improves variety, macro balance or deal usage without raising cost."),
  slotNotes: z.array(z.object({ dayIndex: z.number().int(), mealType: z.string(), note: z.string().max(140) })).max(21).describe("Optional one-line chef notes for specific meals."),
});
export type AiOutput = z.infer<typeof Output>;

export type AiEnrichment = { output: AiOutput; model: string };

export async function enrichWithClaude(input: PlanInput, result: PlanResult, opts: { timeoutMs?: number } = {}): Promise<AiEnrichment | null> {
  if (!env.anthropic.enabled) return null;
  const client = new Anthropic({ apiKey: env.anthropic.apiKey, timeout: opts.timeoutMs ?? 60000, maxRetries: 1 });
  const c = input.constraints;
  const recipesById = new Map(input.recipes.map((r) => [r.id, r]));
  const slotLines = result.slots.map((s) => {
    const alts = (result.candidatesBySlot[`${s.dayIndex}:${s.mealType}`] ?? []).filter((id) => id !== s.recipe.id).slice(0, 5)
      .map((id) => { const r = recipesById.get(id); return r ? `${id} (${r.name})` : null; }).filter(Boolean).join(", ");
    return `day ${s.dayIndex} ${s.mealType}: ${s.recipe.id} (${s.recipe.name}) $${(s.costCents / 100).toFixed(2)}, ${Math.round(s.dealCoveragePct * 100)}% on sale, ${Math.round(s.macrosPerServing.calories)} kcal/${Math.round(s.macrosPerServing.proteinG)}g protein per serving. why: ${s.why}. alternatives: ${alts || "none"}`;
  });
  const dealLines = result.list.filter(lineOnSale).sort((a, b) => (b.retailPriceCents - b.estPriceCents) - (a.retailPriceCents - a.estPriceCents)).slice(0, 40)
    .map((l) => `- ${l.label} @ ${l.storeName}: ${l.detail}`);
  const prompt = [
    `Household: ${c.householdSize} people, ${c.days} days, ${c.mealsPerDay} meals/day, weekly budget $${(c.budgetCents / 100).toFixed(0)}.`,
    `Diet: ${c.dietTags.join(", ") || "none"}. Allergens: ${c.allergens.join(", ") || "none"}. Dislikes: ${c.dislikes.join(", ") || "none"}. Max prep ${c.maxPrepMinutes} min.`,
	`Cooking preferences: styles=${c.cuisinePrefs?.length ? c.cuisinePrefs.map(styleLabel).join(", ") : "any"}; comfort=${skillLabel(c.cookingSkill)}; adventurousness=${adventurousnessLabel(c.adventurousness)}.`,
    `Macro targets per person per day: ${c.macroTargets ? `${c.macroTargets.calories} kcal, ${c.macroTargets.proteinG}g protein, ${c.macroTargets.carbsG}g carbs, ${c.macroTargets.fatG}g fat` : "defaults"}.`,
    `Current plan result: total $${(result.totalCents / 100).toFixed(2)} (${result.overBudget ? "OVER" : "under"} budget), savings $${(result.savingsCents / 100).toFixed(2)} (${Math.round(result.savingsPct * 100)}%), ${Math.round(result.dealCoveragePct * 100)}% of spend on sale. Macros per person/day: ${JSON.stringify(result.macrosPerPersonPerDay)}.`,
    ...(leftoverNightDay(c) >= 0 ? [`Day ${leftoverNightDay(c)} dinner is LEFTOVERS NIGHT: the household eats what is in the fridge. It has no slot; do not plan or mention a recipe for it.`] : []),
    `Stores: ${result.stores.map((s) => `${s.name} (${s.distanceMiles.toFixed(1)} mi)`).join("; ")}.`,
    "", "Meal slots:", ...slotLines, "", "Biggest deals in the basket:", ...dealLines,
  ].join("\n");

  try {
    const msg = await client.messages.parse({
      model: env.anthropic.model,
      max_tokens: 6000,
      thinking: { type: "adaptive" },
      system: "You are GroceryGetter's planning chef: a frugal dietitian who builds weekly menus strictly from this week's grocery discounts. Review the solver's plan. Keep the budget and constraints sacred. Propose swaps only from the listed alternatives and only when they improve variety (never repeat a lunch or dinner within the week, avoid the same protein two days running, mix cuisines), balance macros, or use a bigger discount at no extra cost. Write warmly and concretely; mention store names and real savings. No markdown.",
      messages: [{ role: "user", content: prompt }],
      output_config: { format: zodOutputFormat(Output), effort: "medium" },
    });
    if (msg.stop_reason === "refusal" || !msg.parsed_output) return null;
    return { output: msg.parsed_output, model: msg.model };
  } catch (e) {
    console.warn("[planner] Claude enrichment skipped:", (e as Error).message);
    return null;
  }
}

/** Apply validated swaps/notes to slots. Returns the new slots (caller re-assembles costs). */
export function applyAiSwaps(result: PlanResult, ai: AiOutput, recipesById: Map<string, PlanInput["recipes"][number]>, isAllowed: (r: PlanInput["recipes"][number], dayIndex: number) => boolean = () => true): { slots: PlannedSlot[]; applied: number } {
  const slots = result.slots.map((s) => ({ ...s }));
  let applied = 0;
  for (const swap of ai.swaps) {
    const key = `${swap.dayIndex}:${swap.mealType}`;
    const idx = slots.findIndex((s) => s.dayIndex === swap.dayIndex && s.mealType === swap.mealType);
    if (idx < 0) continue;
    if (!(result.candidatesBySlot[key] ?? []).includes(swap.recipeId)) continue;
    const r = recipesById.get(swap.recipeId);
    if (!r) continue;
    // The candidate lists only hold recipes that passed the filters, but a swap is re-checked anyway:
    // diet, allergens and time are rules, and the model's output is never trusted to keep them.
    if (!isAllowed(r, swap.dayIndex)) continue;
    // Swaps exist to add variety: never bring in a recipe that is already elsewhere on the plan.
    if (slots.some((s, j) => j !== idx && s.recipe.id === r.id)) continue;
    slots[idx] = { ...slots[idx], recipe: r, why: swap.reason.slice(0, 160) };
    applied++;
  }
  for (const n of ai.slotNotes) {
    const s = slots.find((x) => x.dayIndex === n.dayIndex && x.mealType === n.mealType);
    if (s && n.note) s.why = n.note;
  }
  return { slots, applied };
}
