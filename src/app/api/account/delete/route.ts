import { route, json } from "@/lib/api";
import { requireViewer, clearSessionCookie } from "@/lib/auth";
import { deleteAccount } from "@/lib/services/users";
import { cancelSubscriptionsForDeletion } from "@/lib/services/billing";

export const POST = route(async () => {
  const v = await requireViewer();
  // Cancel billing first: if Stripe fails, nothing is deleted and the user can retry.
  await cancelSubscriptionsForDeletion(v.user);
  await deleteAccount(v.user.id);
  await clearSessionCookie();
  return json({ ok: true });
});
