import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { setItemChecked, removeListItem } from "@/lib/services/lists";

export const PATCH = route<{ id: string }>(async (req, { params }) => {
  const v = await requireViewer();
  const { checked } = await body(req, z.object({ checked: z.boolean() }));
  await setItemChecked(v.household.id, v.user.id, params.id, checked);
  return json({ ok: true });
});

export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  const v = await requireViewer();
  await removeListItem(v.household.id, params.id);
  return json({ ok: true });
});
