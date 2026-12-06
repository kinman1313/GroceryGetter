import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { removePantryItem } from "@/lib/services/pantry";

export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  const v = await requireViewer();
  await removePantryItem(v.household.id, params.id);
  return json({ ok: true });
});
