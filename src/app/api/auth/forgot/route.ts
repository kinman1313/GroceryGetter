import { z } from "zod";
import { after } from "next/server";
import { route, body, json } from "@/lib/api";
import { requestPasswordReset } from "@/lib/services/password-reset";

/** Always the same answer, and the lookup and email happen after the response, so neither the words nor the timing show whether an email has an account. */
export const POST = route(async (req) => {
  const { email } = await body(req, z.object({ email: z.string().max(320) }));
  after(async () => { await requestPasswordReset(email).catch((err) => console.error("[password-reset] failed:", err instanceof Error ? err.message : err)); });
  return json({ ok: true, message: "If that email has an account, we've sent a link to reset the password. It works for 60 minutes." });
});
