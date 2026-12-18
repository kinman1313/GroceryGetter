import { route, json } from "@/lib/api";
import { clearSessionCookie, readSession } from "@/lib/auth";
import { discardGuest } from "@/lib/services/guests";

export const POST = route(async () => {
  const session = await readSession();
  await clearSessionCookie();
  // A guest has no account to come back to, so leaving erases what they tried.
  if (session) await discardGuest(session.sub).catch(() => {});
  return json({ ok: true });
});
