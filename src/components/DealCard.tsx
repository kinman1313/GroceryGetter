"use client";
import { useState } from "react";
import { ThumbsDown, ThumbsUp, PackageX, Plus, Check, Sparkles } from "lucide-react";
import type { Deal } from "@/db/schema";
import { api, fmtMoney, fmtPercent } from "@/lib/client";
import { cn } from "./ui";
import { CATALOG_BY_ID } from "@/data/catalog";
import { fmtQty, unitLabel } from "@/lib/normalize/units";
import type { Benchmark } from "@/lib/benchmarks/types";

export type DealWithVote = Deal & { myVote?: string | null; sponsored?: boolean; benchmark?: { typical: Benchmark | null; sale: Benchmark | null } };

/** A per-base-unit price in the units shoppers read: $/lb for weight, ¢/fl oz for volume, $ each for counts. */
export function perUnitText(dollarsPerUnit: number, baseUnit: string): string {
  if (baseUnit === "oz") return `$${(dollarsPerUnit * 16).toFixed(2)}/lb`;
  if (baseUnit === "floz") return `${(dollarsPerUnit * 100).toFixed(1)}¢/fl oz`;
  return `$${dollarsPerUnit.toFixed(2)} ${unitLabel(baseUnit)}`;
}

const benchTitle = (b: Benchmark, what: string) => `${what}: ${b.source === "BLS" ? "U.S. Bureau of Labor Statistics average price" : "USDA Market News average advertised price"}, ${b.region === "0000" ? "U.S. average" : b.region === "national" ? "national" : "your region"}, ${b.period}`;

export function unitPriceText(d: Deal) {
  if (d.pricePerUnitMicros == null || !d.packageUnit) return null;
  const per = d.pricePerUnitMicros / 1e6;
  if (d.packageUnit === "oz") return per * 16 >= 1 ? `$${(per * 16).toFixed(2)}/lb` : `${(per * 100).toFixed(1)}¢/oz`;
  if (d.packageUnit === "floz") return `${(per * 100).toFixed(1)}¢/fl oz`;
  return `$${per.toFixed(2)} each`;
}

export function dealLabel(d: Deal) {
  const c = d.conditions;
  const bits: string[] = [];
  if (d.dealType === "bogo") bits.push("BOGO");
  else if (d.dealType === "multi" && d.qtyRequired > 1) bits.push(`${d.qtyRequired} for ${fmtMoney((d.priceCents ?? 0) * d.qtyRequired)}`);
  else if (d.dealType === "per_lb") bits.push(`${fmtMoney(d.priceCents)}/lb`);
  else if (d.dealType === "percent_off" && d.priceCents == null) bits.push(d.rawPriceText ?? "% off");
  if (c.loyaltyRequired) bits.push("with card");
  if (c.digitalCouponRequired) bits.push("digital coupon");
  if (c.limit) bits.push(`limit ${c.limit}`);
  if (c.minQty && c.minQty > 1 && d.dealType !== "multi") bits.push(`buy ${c.minQty}`);
  return bits;
}

export function DealCard({ deal, compact, onAdd }: { deal: DealWithVote; compact?: boolean; onAdd?: (d: Deal) => Promise<void> | void }) {
  const [d, setD] = useState(deal);
  const [busy, setBusy] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const product = d.canonicalId ? CATALOG_BY_ID[d.canonicalId] : null;
  const up = unitPriceText(d);
  const bits = dealLabel(d);
  async function vote(v: "dead" | "sold_out" | "verified") {
    setBusy(v);
    try { const r = await api<{ deadVotes: number; soldOutVotes: number; verifiedVotes: number; status: Deal["status"]; myVote: string | null }>(`/api/deals/${d.id}/vote`, { method: "POST", json: { vote: v } }); setD({ ...d, ...r }); } finally { setBusy(null); }
  }
  async function add() { if (!onAdd) return; setBusy("add"); try { await onAdd(d); setAdded(true); setTimeout(() => setAdded(false), 1500); } finally { setBusy(null); } }
  const discount = d.discountPct ?? 0;
  return (
    <article className={cn("card flex flex-col p-4", d.status === "dead" && "opacity-50", d.status === "suspect" && "border-citrus-400")}>
      <div className="flex items-start gap-3">
        {d.imageUrl && !compact ? <FlyerImage src={d.imageUrl} /> : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-soft"><span className="truncate">{d.chainName}</span>{d.sponsored && <span className="badge-amber normal-case"><Sparkles className="h-3 w-3" />Sponsored</span>}</div>
          <h3 className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug" title={d.rawName}>{d.rawName}</h3>
          {product && <div className="text-xs text-ink-soft">{product.name.split("(")[0].trim()}{d.packageQty ? ` · ${fmtQty(d.packageQty, d.packageUnit)}` : ""}</div>}
        </div>
        <div className="text-right">
          <div className="text-lg font-bold tabular-nums">{d.priceCents != null ? fmtMoney(d.priceCents) : d.rawPriceText ?? "—"}</div>
          {discount >= 0.05 && <span className={cn("badge-green", discount >= 0.4 && "bg-leaf-600 text-on-accent")}>-{fmtPercent(discount)}</span>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
        {up && <span className="font-semibold text-ink">{up}</span>}
        {product && d.pricePerUnitMicros != null && (d.benchmark?.typical
          ? <span title={benchTitle(d.benchmark.typical, "Typical price")}>· usually {perUnitText(d.benchmark.typical.micros / 1e6, product.baseUnit)} <span className="text-[10px]">(BLS avg)</span></span>
          : <span>· usually {perUnitText(product.baselinePricePerUnit, product.baseUnit)}</span>)}
        {product && d.benchmark?.sale && <span title={benchTitle(d.benchmark.sale, "Average sale price in ads")}>· ads avg {perUnitText(d.benchmark.sale.micros / 1e6, product.baseUnit)} <span className="text-[10px]">(USDA)</span></span>}
        {bits.map((b) => <span key={b} className="chip px-2 py-0.5 text-[11px]">{b}</span>)}
        {d.status === "suspect" && <span className="badge-amber">reported</span>}
        {d.status === "dead" && <span className="badge-red">deal dead</span>}
      </div>
      {!compact && (
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
          <div className="flex items-center gap-1">
            <VoteBtn title="Verified in store" active={d.myVote === "verified"} n={d.verifiedVotes} busy={busy === "verified"} onClick={() => vote("verified")}><ThumbsUp className="h-3.5 w-3.5" /></VoteBtn>
            <VoteBtn title="Sold out" active={d.myVote === "sold_out"} n={d.soldOutVotes} busy={busy === "sold_out"} onClick={() => vote("sold_out")}><PackageX className="h-3.5 w-3.5" /></VoteBtn>
            <VoteBtn title="Deal dead / wrong price" active={d.myVote === "dead"} n={d.deadVotes} busy={busy === "dead"} onClick={() => vote("dead")}><ThumbsDown className="h-3.5 w-3.5" /></VoteBtn>
          </div>
          {onAdd && <button onClick={add} disabled={busy === "add"} className={cn("btn-secondary btn-sm", added && "bg-leaf-50 text-leaf-900")}>{added ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}{added ? "Added" : "Add to list"}</button>}
        </div>
      )}
    </article>
  );
}

function VoteBtn({ children, title, active, n, busy, onClick }: { children: React.ReactNode; title: string; active: boolean; n: number; busy: boolean; onClick: () => void }) {
  return <button type="button" title={title} aria-pressed={active} disabled={busy} onClick={onClick} className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-ink-soft hover:bg-paper-2", active && "bg-leaf-50 text-leaf-900")}>{children}{n > 0 && <span className="tabular-nums">{n}</span>}</button>;
}

/* Flyer thumbnails come from dozens of retailer CDNs; next/image would need every host allow-listed. */
function FlyerImage({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className="h-14 w-14 shrink-0 rounded-lg object-contain" loading="lazy" referrerPolicy="no-referrer" />;
}
