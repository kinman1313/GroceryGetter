import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { clearChecked } from "@/lib/services/lists";

export const POST = route(async (req) => {
  const v = await requireViewer();
  const { listId } = await body(req, z.object({ listId: z.string() }));
  await clearChecked(v.household.id, listId);
  return json({ ok: true });
});
