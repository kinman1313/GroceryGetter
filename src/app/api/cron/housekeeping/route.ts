import { route, json, fail, bearerOk } from "@/lib/api";
import { env } from "@/lib/env";
import { housekeeping } from "@/lib/ingest/pipeline";
import { sendTrialReminders } from "@/lib/services/trial-reminders";

async function run(req: Parameters<Parameters<typeof route>[0]>[0]) {
  if (!bearerOk(req, env.cronSecret)) return fail(401, "Unauthorized");
  const cleanup = await housekeeping();
  const trialReminders = await sendTrialReminders();
  return json({ ok: true, ...cleanup, trialReminders });
}
export const GET = route(run);
export const POST = route(run);
