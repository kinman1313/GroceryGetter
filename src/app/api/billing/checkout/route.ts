import { route, json, fail } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { billingMode, createCheckout, sandboxSetPlan } from "@/lib/services/billing";

export const POST = route(async () => {
  const v = await requireViewer();
  const mode = billingMode();
  if (mode === "stripe") return json(await createCheckout(v.user));
  if (mode !== "sandbox") return fail(503, "Pro checkout isn't open yet. Check back soon.");
  await sandboxSetPlan(v.user, "subscribe");
  return json({ url: "/app?upgraded=1&sandbox=1", sandbox: true });
});
