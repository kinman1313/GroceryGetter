import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { setAllChecked } from "@/lib/services/lists";

const Input = z.object({
  listId: z.string().min(1),
  checked: z.boolean(),
});

export const POST = route(async (req) => {
  const v = await requireViewer();
  const { listId, checked } = await body(req, Input);
  await setAllChecked(v.household.id, listId, v.user.id, checked);
  return json({ ok: true });
});
