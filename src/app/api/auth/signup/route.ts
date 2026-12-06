import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { setSessionCookie } from "@/lib/auth";
import { signup } from "@/lib/services/users";

const Input = z.object({ email: z.string(), password: z.string(), name: z.string(), inviteCode: z.string().optional().nullable(), zip: z.string().optional().nullable() });

export const POST = route(async (req) => {
  const input = await body(req, Input);
  const user = await signup(input);
  await setSessionCookie({ sub: user.id, email: user.email, name: user.name, role: user.role });
  return json({ ok: true, next: input.inviteCode ? "/app" : "/onboarding" });
});
