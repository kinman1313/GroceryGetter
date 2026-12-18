import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { renameUser } from "@/lib/services/account";

export const PUT = route(async (req) => {
  const v = await requireMember("edit your account");
  const { name } = await body(req, z.object({ name: z.string().max(200) }));
  return json({ name: await renameUser(v.user.id, name) });
});
