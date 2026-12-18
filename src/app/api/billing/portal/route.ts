import { route, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { billingMode, createPortal } from "@/lib/services/billing";

export const POST = route(async () => {
  const v = await requireMember("manage your subscription");
  if (billingMode() === "stripe" && v.user.stripeCustomerId) return json(await createPortal(v.user));
  return json({ url: "/app/settings#billing", sandbox: true });
});
