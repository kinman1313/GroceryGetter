import { z } from "zod";
import { route, body, json, fail } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { billingMode, createCheckout, sandboxSetPlan } from "@/lib/services/billing";

export const POST = route(async (req) => {
  const v = await requireMember("start your subscription");
  const { interval } = await body(req, z.object({ interval: z.enum(["month", "year"]).default("month") }));
  const mode = billingMode();
  if (mode === "stripe") return json(await createCheckout(v.user, interval));
  if (mode !== "sandbox") return fail(503, "Pro checkout isn't open yet. Check back soon.");
  await sandboxSetPlan(v.user, "subscribe", interval);
  return json({ url: "/app?upgraded=1&sandbox=1", sandbox: true });
});
