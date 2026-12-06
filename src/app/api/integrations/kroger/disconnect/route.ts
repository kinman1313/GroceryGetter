import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { krogerDisconnect } from "@/lib/services/kroger";

export const POST = route(async () => {
  const v = await requireViewer();
  await krogerDisconnect(v.user.id);
  return json({ ok: true });
});
