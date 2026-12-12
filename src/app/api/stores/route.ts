import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { nearbyContext } from "@/lib/services/deals";

export const GET = route(async (req) => {
  const v = await requireViewer();
  const zip = req.nextUrl.searchParams.get("zip") || v.profile.zip;
  if (!zip) return json({ stores: [], chainSlugs: [] });
  const ctx = await nearbyContext({ userId: v.user.id, zip, radiusMiles: v.profile.radiusMiles, known: v.profile, refresh: req.nextUrl.searchParams.get("refresh") === "1" });
  return json({ zip: ctx.zip, center: ctx.center, live: ctx.live, chainSlugs: ctx.chainSlugs, stores: ctx.stores.map((s) => ({ ...s, hasCircular: ctx.chainSlugs.includes(s.chainSlug), excluded: v.profile.excludedStoreIds.includes(s.id) })) });
});
