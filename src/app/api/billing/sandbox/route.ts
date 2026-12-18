import { z } from "zod";
import { route, body, json, fail } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { billingMode, sandboxSetPlan } from "@/lib/services/billing";

export const POST = route(async (req) => {
  const v = await requireMember("change your plan");
  const { action } = await body(req, z.object({ action: z.enum(["subscribe", "cancel"]) }));
  // Free upgrades only where sandbox billing is allowed; cancelling a sandbox plan is always allowed.
  if (action === "subscribe" && billingMode() !== "sandbox") return fail(403, "Upgrades go through checkout");
  if (action === "cancel" && v.user.planSource !== "sandbox") return fail(400, "Manage your subscription through the billing portal");
  await sandboxSetPlan(v.user, action);
  return json({ ok: true });
});
