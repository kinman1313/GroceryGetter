import { route, json } from "@/lib/api";
import { requireViewer, clearSessionCookie } from "@/lib/auth";
import { deleteAccount } from "@/lib/services/users";

export const POST = route(async () => {
  const v = await requireViewer();
  await deleteAccount(v.user.id);
  await clearSessionCookie();
  return json({ ok: true });
});
