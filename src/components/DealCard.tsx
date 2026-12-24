"use client";
import { useState } from "react";
import { ThumbsDown, ThumbsUp, PackageX, Plus, Check, Sparkles } from "lucide-react";
import type { Deal } from "@/db/schema";
import { api, fmtMoney, fmtPercent } from "@/lib/client";
import { hapticTick } from "@/lib/haptics";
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

const benchTitle = (b: Benchmark, what: string) =>
  `${what}: ${b.source === "BLS" ? "U.S. Bureau of Labor Statistics average price" : "USDA Market News average advertised price"}, ${b.region === "0000" ? "U.S. average" : b.region === "national" ? "national" : "your region"}, ${b.period}`;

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

/** Estimated savings in cents for adding one qualifying purchase of this deal to the shopping list. */
export function dealSavingsCents(d: DealWithVote, qty = Math.max(1, d.conditions.minQty ?? d.qtyRequired ?? 1)): number {
  if (d.priceCents == null || d.priceCents <= 0) return 0;
  const regFromAd =
    d.originalPriceCents && d.originalPriceCents > d.priceCents
      ? d.originalPriceCents
      : d.historyRegularCents && d.historyRegularCents > d.priceCents
        ? d.historyRegularCents
        : null;
  if (regFromAd != null) return Math.max(0, Math.round((regFromAd - d.priceCents) * qty));
  const product = d.canonicalId ? CATALOG_BY_ID[d.canonicalId] : null;
  if (product && d.packageQty && d.packageQty > 0) {
    const baselinePkg = Math.round(product.baselinePricePerUnit * d.packageQty * 100);
    if (baselinePkg > d.priceCents) return Math.round((baselinePkg - d.priceCents) * qty);
  }
  const disc = d.discountPct ?? 0;
  if (disc >= 0.05 && disc < 0.9) {
    const estReg = Math.round(d.priceCents / (1 - disc));
    return Math.max(0, Math.round((estReg - d.priceCents) * qty));
  }
  return 0;
}

export function DealCard({ deal, compact, onAdd }: { deal: DealWithVote; compact?: boolean; onAdd?: (d: DealWithVote) => Promise<void> | void }) {
  const [d, setD] = useState(deal);
  const [busy, setBusy] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [floatChip, setFloatChip] = useState<{ key: number; text: string } | null>(null);
  const product = d.canonicalId ? CATALOG_BY_ID[d.canonicalId] : null;
  const up = unitPriceText(d);
  const bits = dealLabel(d);

  async function vote(v: "dead" | "sold_out" | "verified") {
    setBusy(v);
    try {
      const r = await api<{ deadVotes: number; soldOutVotes: number; verifiedVotes: number; status: Deal["status"]; myVote: string | null }>(
        `/api/deals/${d.id}/vote`,
        { method: "POST", json: { vote: v } },
      );
      setD({ ...d, ...r });
    } finally {
      setBusy(null);
    }
  }

  async function add() {
    if (!onAdd) return;
    setBusy("add");
    try {
      await onAdd(d);
      hapticTick(10);
      const saved = dealSavingsCents(d);
      const chipKey = Date.now();
      setAdded(true);
      setFloatChip({ key: chipKey, text: saved > 0 ? `+${fmtMoney(saved)} saved` : "+1 on list" });
      setTimeout(() => setAdded(false), 1500);
      setTimeout(() => setFloatChip((cur) => (cur?.key === chipKey ? null : cur)), 1400);
    } finally {
      setBusy(null);
    }
  }

  const discount = d.discountPct ?? 0;

  return (
    <article
      className={cn(
        "card-ledger flex flex-col p-4 transition",
        d.status === "dead" && "opacity-55",
        d.status === "suspect" && "border-citrus-400 ring-1 ring-citrus-400/35",
      )}
    >
      <div className="flex items-start gap-3">
        {d.imageUrl && !compact ? <FlyerImage src={d.imageUrl} /> : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
            <span className="truncate">{d.chainName}</span>
            {d.sponsored && (
              <span className="badge-amber normal-case">
                <Sparkles className="h-3 w-3" />Sponsored
              </span>
            )}
          </div>
          <h3 className={cn("mt-0.5 line-clamp-2 font-sans text-sm font-bold leading-snug", d.status === "dead" && "line-through")} title={d.rawName}>
            {d.rawName}
          </h3>
          {product && (
            <div className="mt-0.5 text-xs text-ink-soft">
              {product.name.split("(")[0].trim()}
              {d.packageQty ? <span className="font-mono text-[11px]"> · {fmtQty(d.packageQty, d.packageUnit)}</span> : ""}
            </div>
          )}
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono text-lg font-extrabold leading-tight tabular-nums">
            {d.priceCents != null ? fmtMoney(d.priceCents) : d.rawPriceText ?? "—"}
          </div>
          {discount >= 0.05 && (
            <span className={cn("mt-1", discount >= 0.4 ? "price-tag" : "badge-green")}>
              -{fmtPercent(discount)}
            </span>
          )}
        </div>
      </div>

      {/* Unit-Price Audit Line */}
      {(up || bits.length > 0 || d.status === "suspect" || d.status === "dead") && (
        <div className="mt-3 rounded-lg border border-line bg-surface-2/85 px-2.5 py-2 text-xs text-ink-soft">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            {up && <span className="font-mono font-bold text-ink tabular-nums">{up}</span>}
            {product && d.pricePerUnitMicros != null && (d.benchmark?.typical ? (
              <span className="font-mono text-[11px] tabular-nums" title={benchTitle(d.benchmark.typical, "Typical price")}>
                · usually {perUnitText(d.benchmark.typical.micros / 1e6, product.baseUnit)}{" "}
                <span className="text-[10px] uppercase text-ink-soft/80">(BLS avg)</span>
              </span>
            ) : (
              <span className="font-mono text-[11px] tabular-nums">
                · usually {perUnitText(product.baselinePricePerUnit, product.baseUnit)}
              </span>
            ))}
            {product && d.benchmark?.sale && (
              <span className="font-mono text-[11px] tabular-nums" title={benchTitle(d.benchmark.sale, "Average sale price in ads")}>
                · ads avg {perUnitText(d.benchmark.sale.micros / 1e6, product.baseUnit)}{" "}
                <span className="text-[10px] uppercase text-ink-soft/80">(USDA)</span>
              </span>
            )}
          </div>
          {(bits.length > 0 || d.status === "suspect" || d.status === "dead") && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {bits.map((b) => (
                <span key={b} className="rounded border border-line-strong/60 bg-surface px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  {b}
                </span>
              ))}
              {d.status === "suspect" && <span className="badge-amber">reported</span>}
              {d.status === "dead" && <span className="badge-red">deal dead</span>}
            </div>
          )}
        </div>
      )}

      {!compact && (
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-dashed border-line pt-3 mt-3">
          <div className="flex items-center gap-1">
            <VoteBtn title="Verified in store" active={d.myVote === "verified"} n={d.verifiedVotes} busy={busy === "verified"} onClick={() => vote("verified")}>
              <ThumbsUp className="h-3.5 w-3.5" />
            </VoteBtn>
            <VoteBtn title="Sold out" active={d.myVote === "sold_out"} n={d.soldOutVotes} busy={busy === "sold_out"} onClick={() => vote("sold_out")}>
              <PackageX className="h-3.5 w-3.5" />
            </VoteBtn>
            <VoteBtn title="Deal dead / wrong price" active={d.myVote === "dead"} n={d.deadVotes} busy={busy === "dead"} onClick={() => vote("dead")}>
              <ThumbsDown className="h-3.5 w-3.5" />
            </VoteBtn>
          </div>
          {onAdd && (
            <div className="relative">
              {floatChip && (
                <span
                  key={floatChip.key}
                  aria-live="polite"
                  className="delta-float pointer-events-none absolute -top-7 right-0 z-10 whitespace-nowrap rounded-md border border-wood/30 bg-citrus-400 px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums text-[#19241c] shadow-sm"
                >
                  {floatChip.text}
                </span>
              )}
              <button
                type="button"
                onClick={add}
                disabled={busy === "add"}
                className={cn("btn-secondary btn-sm", added && "border-leaf-600 bg-leaf-50 text-leaf-900")}
              >
                {added ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {added ? "Added" : "Add to list"}
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function VoteBtn({
  children,
  title,
  active,
  n,
  busy,
  onClick,
}: {
  children: React.ReactNode;
  title: string;
  active: boolean;
  n: number;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      disabled={busy}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 font-mono text-xs transition",
        active ? "border-leaf-600/40 bg-leaf-50 font-bold text-leaf-900" : "border-transparent text-ink-soft hover:border-line hover:bg-paper-2 hover:text-ink",
      )}
    >
      {children}
      {n > 0 && <span className="tabular-nums">{n}</span>}
    </button>
  );
}

/* Flyer thumbnails come from dozens of retailer CDNs; next/image would need every host allow-listed. */
function FlyerImage({ src }: { src: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className="h-14 w-14 shrink-0 rounded-lg border border-line bg-white p-1 object-contain"
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
}