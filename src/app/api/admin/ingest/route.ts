import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { runIngestion } from "@/lib/ingest/pipeline";
import { env } from "@/lib/env";
import { UserError } from "@/lib/services/users";

export const maxDuration = 300;
export const POST = route(async (req) => {
  await requireAdmin();
  const { zip, sources, radiusMiles } = await body(req, z.object({ zip: z.string().regex(/^\d{5}$/), sources: z.array(z.enum(["flipp", "demo", "kroger", "walmart"])).optional(), radiusMiles: z.number().min(1).max(25).optional() }));
  if (sources?.includes("demo") && !env.demoDealsAllowed) throw new UserError(400, "Sample (demo) circulars are turned off on the live site. Pick Flipp or Kroger.");
  const r = await runIngestion({ zip, trigger: "manual", sources, radiusMiles, force: true });
  return json({ status: r.status, circulars: r.circularsSeen, items: r.itemsSeen, deals: r.dealsUpserted, matched: r.matched, error: r.error, log: r.log });
});
