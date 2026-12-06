import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { renameHousehold } from "@/lib/services/households";

export const POST = route(async (req) => {
  const v = await requireViewer();
  const { name } = await body(req, z.object({ name: z.string() }));
  await renameHousehold(v.household.id, v.user.id, name);
  return json({ ok: true });
});
