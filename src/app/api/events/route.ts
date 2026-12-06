import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { getViewer } from "@/lib/auth";
import { track } from "@/lib/services/events";

const ALLOWED = new Set(["share.viewed", "share.copied", "share.clicked_cta", "pricing.viewed", "landing.cta", "plan.viewed", "list.opened"]);
export const POST = route(async (req) => {
  const v = await getViewer();
  const { name, props } = await body(req, z.object({ name: z.string(), props: z.record(z.string(), z.unknown()).optional() }));
  if (ALLOWED.has(name)) await track(v?.user.id ?? null, name, props ?? {});
  return json({ ok: true });
});
