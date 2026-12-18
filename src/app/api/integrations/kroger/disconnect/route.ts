import { route, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { krogerDisconnect } from "@/lib/services/kroger";

export const POST = route(async () => {
  const v = await requireMember("manage your Kroger connection");
  await krogerDisconnect(v.user.id);
  return json({ ok: true });
});
