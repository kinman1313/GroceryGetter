import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { renameHousehold } from "@/lib/services/households";

export const POST = route(async (req) => {
  const v = await requireMember("rename your household");
  const { name } = await body(req, z.object({ name: z.string() }));
  await renameHousehold(v.household.id, v.user.id, name);
  return json({ ok: true });
});
