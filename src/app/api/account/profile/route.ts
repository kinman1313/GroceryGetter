import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { renameUser } from "@/lib/services/account";

export const PUT = route(async (req) => {
  const v = await requireViewer();
  const { name } = await body(req, z.object({ name: z.string().max(200) }));
  return json({ name: await renameUser(v.user.id, name) });
});
