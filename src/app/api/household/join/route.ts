import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { joinHousehold } from "@/lib/services/households";

export const POST = route(async (req) => {
  const v = await requireMember("join a household");
  const { code } = await body(req, z.object({ code: z.string().min(4).max(12) }));
  const h = await joinHousehold(v.user.id, code);
  return json({ household: { id: h.id, name: h.name } });
});
