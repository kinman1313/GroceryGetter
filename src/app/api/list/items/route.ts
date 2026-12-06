import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { addListItem } from "@/lib/services/lists";

export const POST = route(async (req) => {
  const v = await requireViewer();
  const input = await body(req, z.object({ label: z.string(), qty: z.number().min(0.25).max(99).optional(), storeId: z.string().nullable().optional(), storeName: z.string().nullable().optional(), dealId: z.string().nullable().optional() }));
  return json({ item: await addListItem(v.household.id, v.user.id, input) });
});
