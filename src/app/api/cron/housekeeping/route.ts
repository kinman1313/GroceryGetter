import { route, json, fail, bearerOk } from "@/lib/api";
import { env } from "@/lib/env";
import { housekeeping } from "@/lib/ingest/pipeline";

async function run(req: Parameters<Parameters<typeof route>[0]>[0]) {
  if (!bearerOk(req, env.cronSecret)) return fail(401, "Unauthorized");
  return json({ ok: true, ...(await housekeeping()) });
}
export const GET = route(run);
export const POST = route(run);
