import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requirePro } from "@/lib/auth";
import { swapSlot } from "@/lib/services/plan";

export const POST = route<{ id: string }>(async (req, { params }) => {
  const v = await requirePro();
  const { recipeId } = await body(req, z.object({ recipeId: z.string().optional().nullable() }));
  return json({ plan: await swapSlot(v.household.id, v.user.id, params.id, recipeId) });
});
