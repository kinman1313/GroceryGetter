import { z } from "zod";
import { route, body, json, fail } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { billingMode, sandboxSetPlan } from "@/lib/services/billing";

export const POST = route(async (req) => {
  const v = await requireViewer();
  if (billingMode() !== "sandbox" && v.user.planSource === "stripe") return fail(400, "Manage your subscription through the billing portal");
  const { action } = await body(req, z.object({ action: z.enum(["subscribe", "cancel"]) }));
  await sandboxSetPlan(v.user, action);
  return json({ ok: true });
});
