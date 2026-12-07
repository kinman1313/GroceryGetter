import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { ensureActiveList } from "@/lib/services/lists";
import { storeCardHints } from "@/lib/services/loyalty";

/** Polled by the live list UI; `since` lets clients skip unchanged payloads. */
export const GET = route(async (req) => {
  const v = await requireViewer();
  const { list, items } = await ensureActiveList(v.household.id, v.user.id);
  const since = Number(req.nextUrl.searchParams.get("since") || 0);
  if (since && since === list.version) return json({ unchanged: true, version: list.version });
  return json({ list, items, version: list.version, me: v.user.id, stores: await storeCardHints(v.household.id, items) });
});
