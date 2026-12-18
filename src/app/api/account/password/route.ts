import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { changePassword } from "@/lib/services/users";

export const POST = route(async (req) => {
  const v = await requireMember("change your password");
  const { current, next } = await body(req, z.object({ current: z.string(), next: z.string() }));
  await changePassword(v.user.id, current, next);
  return json({ ok: true });
});
