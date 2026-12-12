import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { resetPassword } from "@/lib/services/password-reset";

export const POST = route(async (req) => {
  const { token, password } = await body(req, z.object({ token: z.string().max(200), password: z.string().max(200) }));
  await resetPassword(token, password);
  return json({ ok: true, next: "/login?reset=1" });
});
