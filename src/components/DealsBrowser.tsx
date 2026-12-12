"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { api, timeAgo } from "@/lib/client";
import { Alert, Empty, Spinner, cn } from "./ui";
import { DealCard, type DealWithVote } from "./DealCard";
import { CATEGORY_ORDER } from "@/data/catalog";
import type { Deal } from "@/db/schema";

type Resp = { deals: DealWithVote[]; total: number; stores: { id: string; chainSlug: string; chainName: string; name: string; distanceMiles: number; locationPrecision?: "exact" | "zip_centroid" }[]; live: boolean; stats?: { total: number; heavy: number; chains: number; categories: { category: string; n: number }[]; lastFetchedAt: number | null } };
const SORTS: [string, string][] = [["score", "Best deals"], ["discount", "Biggest % off"], ["unit_price", "Lowest unit price"], ["price", "Lowest price"], ["newest", "Newest"]];

export function DealsBrowser() {
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [category, setCategory] = useState(sp.get("category") ?? "");
  const [store, setStore] = useState(sp.get("store") ?? "");
  const [sort, setSort] = useState(sp.get("sort") ?? "score");
  const [min, setMin] = useState(sp.get("min") ?? "");
  const [all, setAll] = useState(false);
  const [data, setData] = useState<Resp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const resetPage = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(0); };
  const limit = 48;

  const load = useCallback(async (refresh = false) => {
    setLoading(true); setError(null);
    const params = new URLSearchParams({ sort, limit: String(limit), offset: String(page * limit), stats: "1" });
    if (q) params.set("q", q); if (category) params.set("category", category); if (store) params.set("store", store); if (min) params.set("min", min); if (all) params.set("all", "1"); if (refresh) params.set("refresh", "1");
    try { setData(await api<Resp>(`/api/deals?${params}`)); } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }, [q, category, store, sort, min, all, page]);

  useEffect(() => { const t = setTimeout(() => load(), q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => { const p = new URLSearchParams(); if (q) p.set("q", q); if (category) p.set("category", category); if (store) p.set("store", store); if (sort !== "score") p.set("sort", sort); if (min) p.set("min", min); router.replace(`/app/deals${p.size ? `?${p}` : ""}`, { scroll: false }); }, [q, category, store, sort, min, router]);

  const chains = useMemo(() => { const m = new Map<string, { name: string; dist: number; exact: boolean }>(); for (const s of data?.stores ?? []) { const exact = s.locationPrecision !== "zip_centroid"; const prev = m.get(s.chainSlug); if (!prev || (exact && !prev.exact) || (exact === prev.exact && prev.dist > s.distanceMiles)) m.set(s.chainSlug, { name: s.chainName, dist: s.distanceMiles, exact }); } return [...m.entries()].sort((a, b) => Number(b[1].exact) - Number(a[1].exact) || a[1].dist - b[1].dist); }, [data]);
  const addToList = async (d: Deal) => { await api("/api/list/items", { method: "POST", json: { label: d.rawName, qty: Math.max(1, d.conditions.minQty ?? d.qtyRequired ?? 1), storeName: d.chainName, dealId: d.id } }); };
  const pages = data ? Math.ceil(data.total / limit) : 0;

  return (
    <div className="space-y-4">
      <div className="card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" /><input className="input pl-9" placeholder="Search chicken, eggs, Jewel…" value={q} onChange={(e) => resetPage(setQ)(e.target.value)} /></label>
          <select className="input w-auto" value={sort} onChange={(e) => resetPage(setSort)(e.target.value)}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select className="input w-auto" value={min} onChange={(e) => resetPage(setMin)(e.target.value)}><option value="">Any discount</option><option value="0.2">20%+ off</option><option value="0.3">30%+ off</option><option value="0.5">50%+ off</option></select>
          <button className="btn-ghost btn-sm" onClick={() => load(true)} title="Re-fetch circulars now"><RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />Refresh</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button className={cn("chip", !category && "chip-on")} onClick={() => resetPage(setCategory)("")}>All</button>
          {CATEGORY_ORDER.map((c) => { const n = data?.stats?.categories.find((x) => x.category === c)?.n; return n ? <button key={c} className={cn("chip", category === c && "chip-on")} onClick={() => resetPage(setCategory)(category === c ? "" : c)}>{c} <span className="opacity-60">{n}</span></button> : null; })}
        </div>
        {chains.length > 1 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button className={cn("chip", !store && "chip-on")} onClick={() => resetPage(setStore)("")}>All stores</button>
            {chains.map(([slug, c]) => <button key={slug} className={cn("chip", store === slug && "chip-on")} onClick={() => resetPage(setStore)(store === slug ? "" : slug)}>{c.name} <span className="opacity-60">{c.exact ? `${c.dist} mi` : "location not confirmed"}</span></button>)}
          </div>
        )}
        <label className="mt-3 flex items-center gap-2 text-xs text-ink-soft"><input type="checkbox" checked={all} onChange={(e) => resetPage(setAll)(e.target.checked)} className="accent-leaf-600" /><SlidersHorizontal className="h-3.5 w-3.5" />Include unmatched items (no unit-price comparison)</label>
      </div>
      {data?.stats && <div className="text-xs text-ink-soft">{data.total} deals{store || category || q ? " match" : ""} · {data.stats.chains} stores · ads refreshed {timeAgo(data.stats.lastFetchedAt)}{data.live ? "" : " · showing sample circulars until live ads load"}</div>}
      {error && <Alert tone="error">{error}</Alert>}
      {loading && !data ? <div className="flex justify-center py-20"><Spinner className="h-6 w-6" /></div> : data && data.deals.length === 0 ? <Empty title="No deals match" body={q || category || store || min ? "Try clearing a filter." : "Circulars for this ZIP are still loading. Hit Refresh in a minute."} /> : (
        <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", loading && "opacity-60")}>{data?.deals.map((d) => <DealCard key={d.id} deal={d} onAdd={addToList} />)}</div>
      )}
      {pages > 1 && <div className="flex items-center justify-center gap-2 text-sm"><button className="btn-ghost btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span className="text-ink-soft">Page {page + 1} of {pages}</span><button className="btn-ghost btn-sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button></div>}
    </div>
  );
}
