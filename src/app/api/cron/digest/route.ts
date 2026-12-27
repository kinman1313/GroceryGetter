import { route, json, fail, bearerOk } from "@/lib/api";
import { env } from "@/lib/env";
import { sendWeeklyDigests } from "@/lib/services/weekly-digest";

export const maxDuration = 300;

/** Wednesday morning "New Ads Are Live" weekly deals digest (13:00 UTC = 7:00 AM CST / 8:00 AM CDT). */
async function run(req: Parameters<Parameters<typeof route>[0]>[0]) {
  if (!bearerOk(req, env.cronSecret)) return fail(401, "Unauthorized");
  const result = await sendWeeklyDigests();
  return json({ ok: true, ...result });
}

export const GET = route(run);
export const POST = route(run);