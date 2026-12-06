import { route, json, fail, bearerOk } from "@/lib/api";
import { env } from "@/lib/env";
import { activeZips, runIngestion } from "@/lib/ingest/pipeline";

export const maxDuration = 300;

/**
 * Weekly refresh (Tuesday night / Wednesday 04:00 UTC per vercel.json) for every ZIP with an
 * onboarded household, plus a daily light refresh. Protected by CRON_SECRET.
 */
async function run(req: Parameters<Parameters<typeof route>[0]>[0]) {
  if (!bearerOk(req, env.cronSecret)) return fail(401, "Unauthorized");
  const only = req.nextUrl.searchParams.get("zip");
  const zips = only ? [only] : await activeZips();
  const results = [];
  for (const zip of zips) {
    const r = await runIngestion({ zip, trigger: "cron" });
    results.push({ zip, status: r.status, circulars: r.circularsSeen, deals: r.dealsUpserted, matched: r.matched, error: r.error });
  }
  return json({ ok: true, mode: req.nextUrl.searchParams.get("mode") ?? "weekly", zips: zips.length, results });
}
export const GET = route(run);
export const POST = route(run);
