import { route, json, fail } from "@/lib/api";
import { billingMode, handleStripeEvent } from "@/lib/services/billing";

export const POST = route(async (req) => {
  if (billingMode() !== "stripe") return fail(503, "Stripe not configured");
  const raw = await req.text();
  return json(await handleStripeEvent(raw, req.headers.get("stripe-signature")));
});
