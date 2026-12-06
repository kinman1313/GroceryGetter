import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { billingMode, createCheckout, sandboxSetPlan } from "@/lib/services/billing";

export const POST = route(async () => {
  const v = await requireViewer();
  if (billingMode() === "stripe") return json(await createCheckout(v.user));
  await sandboxSetPlan(v.user, "subscribe");
  return json({ url: "/app?upgraded=1&sandbox=1", sandbox: true });
});
