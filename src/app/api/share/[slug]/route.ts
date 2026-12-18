import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { setShareEnabled } from "@/lib/services/trips";

export const POST = route(async (req) => {
  const v = await requireMember("share your savings");
  const { tripId, enabled } = await body(req, z.object({ tripId: z.string(), enabled: z.boolean() }));
  const t = await setShareEnabled(v.household.id, tripId, enabled);
  return json({ shareEnabled: t.shareEnabled });
});
