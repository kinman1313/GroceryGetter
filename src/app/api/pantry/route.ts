import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { listPantry, addPantryItem, PANTRY_QUICK_PICKS } from "@/lib/services/pantry";

export const GET = route(async () => {
  const v = await requireViewer();
  return json({ items: await listPantry(v.household.id), quickPicks: PANTRY_QUICK_PICKS });
});

export const POST = route(async (req) => {
  const v = await requireViewer();
  const input = await body(req, z.object({ label: z.string(), canonicalId: z.string().nullable().optional(), qty: z.number().min(0).max(10000).nullable().optional(), unit: z.string().nullable().optional() }));
  return json({ item: await addPantryItem(v.household.id, v.user.id, input) });
});
