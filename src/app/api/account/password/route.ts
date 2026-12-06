import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { changePassword } from "@/lib/services/users";

export const POST = route(async (req) => {
  const v = await requireViewer();
  const { current, next } = await body(req, z.object({ current: z.string(), next: z.string() }));
  await changePassword(v.user.id, current, next);
  return json({ ok: true });
});
