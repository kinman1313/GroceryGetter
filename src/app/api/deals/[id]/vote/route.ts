import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { voteDeal } from "@/lib/services/deals";

export const POST = route<{ id: string }>(async (req, { params }) => {
  const v = await requireViewer();
  const { vote } = await body(req, z.object({ vote: z.enum(["dead", "sold_out", "verified"]) }));
  return json(await voteDeal(v.user.id, params.id, vote));
});
