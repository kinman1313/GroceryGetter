import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requirePro, requireViewer } from "@/lib/auth";
import { createPlanForViewer, safeActivePlan } from "@/lib/services/plan";

export const GET = route(async () => {
  const v = await requireViewer();
  return json({ plan: await safeActivePlan(v.household.id, v.user.id), isPro: v.isPro });
});

const Input = z.object({
  useAi: z.boolean().optional(),
  keepRecipeIds: z.array(z.string()).optional(),
  overrides: z.object({ budgetCents: z.number().int().min(1000).max(200000).optional(), householdSize: z.number().int().min(1).max(12).optional(), mealsPerDay: z.number().int().min(1).max(4).optional(), maxStores: z.number().int().min(1).max(4).optional(), days: z.number().int().min(1).max(7).optional(), leftoverNight: z.boolean().optional() }).optional(),
});

export const POST = route(async (req) => {
  const v = await requirePro();
  const input = await body(req, Input);
  const res = await createPlanForViewer({ householdId: v.household.id, userId: v.user.id, profile: v.profile, useAi: v.isGuest ? false : input.useAi, overrides: input.overrides, keepRecipeIds: input.keepRecipeIds });
  return json({ planId: res.planId, listId: res.listId, summary: { totalCents: res.result.totalCents, weeklyCents: res.result.weeklyCents, savingsCents: res.result.savingsCents, overBudget: res.result.overBudget, aiModel: res.result.aiModel } });
});
