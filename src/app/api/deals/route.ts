import { route, json, fail } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { nearbyContext, queryDeals, userVotes, dealStats } from "@/lib/services/deals";
import { dealBenchmarks } from "@/lib/benchmarks";

export const GET = route(async (req) => {
  const v = await requireViewer();
  const sp = req.nextUrl.searchParams;
  // A guest browses their own ZIP only: another ZIP, or a forced refresh, would make us scan on demand.
  const zip = (v.isGuest ? null : sp.get("zip")) || v.profile.zip;
  if (!zip) return fail(400, "Set your ZIP code first");
  const ctx = await nearbyContext({ userId: v.user.id, zip, radiusMiles: v.profile.radiusMiles, known: v.profile, excludedStoreIds: v.profile.excludedStoreIds, refresh: sp.get("refresh") === "1" && !v.isGuest });
  const sort = (sp.get("sort") as "score" | "discount" | "unit_price" | "price" | "newest" | null) ?? "score";
  const { deals, total } = await queryDeals(ctx, {
    category: sp.get("category"), chainSlug: sp.get("store"), q: sp.get("q"), sort,
    minDiscount: sp.get("min") ? Number(sp.get("min")) : null, onlyMatched: sp.get("all") !== "1",
    limit: Math.min(200, Number(sp.get("limit") || 60)), offset: Number(sp.get("offset") || 0),
  });
  const votes = await userVotes(v.user.id, deals.map((d) => d.id));
  // Optional government benchmarks (BENCHMARK_TYPICAL_PRICES / BENCHMARK_SALE_PRICES); empty when both are off.
  const bench = await dealBenchmarks(deals.map((d) => d.canonicalId).filter((id): id is string => Boolean(id)), ctx.center.state);
  const stats = sp.get("stats") === "1" ? await dealStats(ctx) : undefined;
  return json({ deals: deals.map((d) => ({ ...d, myVote: votes[d.id] ?? null, ...(d.canonicalId && bench.has(d.canonicalId) ? { benchmark: bench.get(d.canonicalId) } : {}) })), total, stores: ctx.stores.filter((s) => ctx.chainSlugs.includes(s.chainSlug)).map((s) => ({ id: s.id, chainSlug: s.chainSlug, chainName: s.chainName, name: s.name, distanceMiles: Math.round(s.distanceMiles * 10) / 10, locationPrecision: s.locationPrecision })), live: ctx.live, stats });
});
