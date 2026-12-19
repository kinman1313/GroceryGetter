import { route, json, fail, bearerOk } from "@/lib/api";
import { env } from "@/lib/env";
import { housekeeping } from "@/lib/ingest/pipeline";
import { sendTrialReminders } from "@/lib/services/trial-reminders";
import { purgeStaleGuests } from "@/lib/services/guests";
import { refreshBenchmarksIfDue } from "@/lib/benchmarks";

async function run(req: Parameters<Parameters<typeof route>[0]>[0]) {
  if (!bearerOk(req, env.cronSecret)) return fail(401, "Unauthorized");
  const cleanup = await housekeeping();
  const trialReminders = await sendTrialReminders();
  // Guests who never came back (14 days idle) go, with their sandbox household. Members and price history are never touched.
  const guestsPurged = await purgeStaleGuests();
  // Government price benchmarks: only when switched on (BENCHMARKS_BLS / BENCHMARKS_USDA) and due; never fails the cron.
  const benchmarks = await refreshBenchmarksIfDue().catch((e: Error) => [{ status: "failed", error: e.message }]);
  return json({ ok: true, ...cleanup, trialReminders, guestsPurged, benchmarks });
}
export const GET = route(run);
export const POST = route(run);
