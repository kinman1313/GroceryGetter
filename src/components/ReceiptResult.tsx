"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, Plus, Share2, Trash2, ShieldCheck, TriangleAlert, ArrowRight, Receipt } from "lucide-react";
import type { Reconciliation } from "@/lib/receipts/reconcile";
import { api, ApiError, fmtMoney } from "@/lib/client";
import { ReceiptScanner } from "./ReceiptScanner";
import { Alert, Spinner, Stamp, cn } from "./ui";

type Props = {
  receipt: {
    id: string;
    status: "scanned" | "applied";
    method: "ai" | "ocr" | "pdf-text";
    chainName: string | null;
    purchasedAt: number;
    parts: number;
    pricesRecorded: number;
    subtotalCents: number | null;
  };
  recon: Reconciliation;
  labels: Record<string, string>;
  notBought: string[];
  target: "list" | "trip" | "none";
  shareUrl: string | null;
};

const BASIS: Record<string, string> = {
  receipt: "store sale",
  store: "ad price",
  history: "vs store's usual",
  typical: "~ est.",
};

export function ReceiptResult({ receipt, recon, labels, notBought, target, shareUrl }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<"apply" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const applied = receipt.status === "applied";
  const date = new Date(receipt.purchasedAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const est = recon.estimatedSavingsCents > 0;
  const planDiff = recon.plan.plannedCents - recon.plan.paidCents;

  async function finish() {
    setBusy("apply");
    setError(null);
    try {
      const r = await api<{ shareUrl: string }>(`/api/receipts/${receipt.id}/apply`, { method: "POST" });
      router.push(`${r.shareUrl}?mine=1`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't finish the trip");
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    setError(null);
    try {
      await api(`/api/receipts/${receipt.id}`, { method: "DELETE" });
      router.push("/app/receipts");
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't delete");
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-28 lg:pb-8">
      <div>
        <Link href="/app/receipts" className="mb-2 inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-ink-soft hover:text-ink">
          <ArrowLeft className="h-3.5 w-3.5" />All receipts
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-citrus-600">
              Register Audit{receipt.parts > 1 ? ` · ${receipt.parts} photos` : ""}
            </div>
            <h1 className="mt-0.5 font-display text-2xl font-extrabold sm:text-3xl">
              {receipt.chainName ?? "Your store"} · {date}
            </h1>
            {receipt.method !== "ai" && (
              <p className="mt-1 text-xs text-ink-soft">
                {receipt.method === "pdf-text" ? "Read from your e-receipt." : "Read with basic OCR: give the lines a quick look."}
              </p>
            )}
          </div>
          <Stamp tone={applied ? "green" : "amber"}>
            {applied ? "Reconciled" : "Review Tape"}
          </Stamp>
        </div>
      </div>

      {/* Audited Totals Ledger Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card border-t-[3px] border-t-line-strong p-4">
          <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">You paid</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums">{fmtMoney(recon.totalCents)}</div>
          {recon.taxCents > 0 && <div className="mt-1 font-mono text-[11px] text-ink-soft">incl. {fmtMoney(recon.taxCents)} tax</div>}
        </div>
        <div className="card border-t-[3px] border-t-leaf-600 p-4">
          <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">You saved</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-leaf-700" data-testid="receipt-saved">
            {est ? "~" : ""}{fmtMoney(recon.savingsCents)}
          </div>
          <div className="mt-1 text-xs text-ink-soft">
            {recon.usedPrintedTotal
              ? "as printed on your receipt"
              : recon.savingsCents === 0
                ? "no sale prices we can vouch for"
                : est
                  ? `${fmtMoney(recon.exactSavingsCents)} at the store's own prices`
                  : "at the store's own prices"}
          </div>
        </div>
        {recon.plan.itemsBought > 0 && (
          <div className={cn("card col-span-2 border-t-[3px] p-4 sm:col-span-1", planDiff >= 0 ? "border-t-leaf-600" : "border-t-tomato-600")}>
            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">vs your plan</div>
            <div className={cn("mt-1 font-mono text-2xl font-bold tabular-nums", planDiff >= 0 ? "text-leaf-700" : "text-tomato-600")}>
              {planDiff >= 0 ? "−" : "+"}{fmtMoney(Math.abs(planDiff))}
            </div>
            <div className="mt-1 text-xs text-ink-soft">
              {recon.plan.itemsBought} of {recon.plan.itemsOnList} list items, {planDiff >= 0 ? "under" : "over"} plan
            </div>
          </div>
        )}
      </div>

      {(recon.quality === "partial" || recon.quality === "unknown") && !applied && (
        <Alert tone="warn">
          <TriangleAlert className="mr-1.5 inline h-4 w-4" />
          {recon.quality === "partial"
            ? `Some lines didn't come through: the items add up to ${fmtMoney(recon.itemsCents)}${receipt.subtotalCents ? ` of the receipt's ${fmtMoney(receipt.subtotalCents)}` : ""}.`
            : "We couldn't find the receipt's total."}{" "}
          A long receipt? Add the bottom half.
          <div className="mt-3">
            <ReceiptScanner variant="secondary" receiptId={receipt.id} label="Add another photo" showUpload />
          </div>
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      {/* Register Tape Line-by-Line Audit */}
      <section className="card overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line-strong bg-surface-2 px-4 py-3">
          <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-ink">
            <Receipt className="h-4 w-4 text-leaf-700" />
            {recon.lines.length} Register Lines
          </span>
          <span className="font-mono text-[11px] text-ink-soft">
            {recon.plan.itemsBought ? `${recon.lines.filter((l) => l.listItemId).length} on your list · ` : ""}
            {recon.unplanned.count} extra
          </span>
        </header>
        <ul className="divide-y divide-dashed divide-line">
          {recon.lines.map((l) => {
            const saved = l.regularCents - l.paidCents;
            return (
              <li key={l.index} className="flex items-start gap-3 px-4 py-3 text-sm">
                <span
                  className={cn(
                    "mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md",
                    l.listItemId ? "bg-leaf-600 text-on-accent shadow-xs" : "border border-line-strong bg-surface-2 text-ink-soft",
                  )}
                  title={l.listItemId ? "On your list" : "Not on your list"}
                >
                  {l.listItemId ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3 w-3" />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold capitalize">
                    {l.qty > 1 && <span className="mr-1.5 font-mono text-xs text-ink-soft">{l.qty}×</span>}
                    {l.name}
                    {l.weightLb ? <span className="ml-1.5 font-mono text-xs font-normal normal-case text-ink-soft">({l.weightLb} lb)</span> : null}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                    <span className="truncate">
                      {l.listItemId ? `For “${labels[l.listItemId] ?? "list item"}”` : l.isFood ? "Extra" : "Not groceries"}
                    </span>
                    {l.basis && saved > 0 && <span className="badge-green">{BASIS[l.basis]}</span>}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold">{fmtMoney(l.paidCents)}</div>
                  {saved > 0 && (
                    <div className="text-[11px] text-ink-soft line-through">
                      {l.basis === "typical" ? "~" : ""}{fmtMoney(l.regularCents)}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {notBought.length > 0 && !applied && target === "list" && (
        <div className="ticket-edge p-4 text-sm">
          <div className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
            Not on this receipt ({notBought.length})
          </div>
          <p className="mt-1.5 leading-relaxed text-ink-soft">
            {notBought.slice(0, 12).join(", ")}
            {notBought.length > 12 ? `, +${notBought.length - 12} more` : ""}. They stay on your list for next time.
          </p>
        </div>
      )}

      <p className="flex items-start gap-2 rounded-xl border border-line bg-surface-2/80 px-3.5 py-2.5 text-xs text-ink-soft">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-leaf-600" />
        <span>
          Your photo wasn&apos;t kept.{" "}
          {receipt.pricesRecorded > 0
            ? `${receipt.pricesRecorded} prices from this receipt now help price ${receipt.chainName ?? "this store"} for shoppers nearby (anonymously).`
            : "Savings marked ~ are measured against typical U.S. prices."}
        </span>
      </p>

      {/* Sticky Confirm & Flex Bar */}
      <div className="fixed inset-x-0 bottom-[58px] z-20 border-t-2 border-line bg-surface/95 p-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-2.5">
          {applied && shareUrl ? (
            <Link href={shareUrl} className="btn-accent btn-lg flex-1">
              <Share2 className="h-4 w-4" />See your Receipt Flex card<ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <button type="button" className="btn-primary btn-lg flex-1" onClick={finish} disabled={busy !== null}>
              {busy === "apply" ? <Spinner /> : <Check className="h-4 w-4" />}
              {target === "trip" ? "Add to my finished trip" : "Looks right · finish trip"}
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={remove} disabled={busy !== null} aria-label="Delete this scan">
            {busy === "delete" ? <Spinner /> : <Trash2 className="h-4 w-4" />}
            <span className="hidden sm:inline">Delete scan</span>
          </button>
        </div>
      </div>
    </div>
  );
}