import Link from "next/link";
import { ChevronRight, Receipt, ShieldCheck } from "lucide-react";
import { requireViewer } from "@/lib/auth";
import { listReceipts, receiptSavings } from "@/lib/services/receipts";
import { ReceiptScanner } from "@/components/ReceiptScanner";
import { GuestWall } from "@/components/GuestPrompts";
import { Stat } from "@/components/ui";
import { fmtMoney } from "@/lib/client";

export const metadata = { title: "Receipts" };

export default async function ReceiptsPage() {
  const v = await requireViewer();
  if (v.isGuest) {
    return (
      <GuestWall
        title="Snap your receipt"
        body="Scanning a receipt logs what you really paid and saved, and it needs an account to keep. Create a free account and your first scan is one photo away."
      />
    );
  }
  const [rows, real] = await Promise.all([listReceipts(v.household.id), receiptSavings(v.household.id)]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="card overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="ledger-grid p-6 text-center sm:p-8">
          <span className="badge-amber">Optical Register Audit</span>
          <h1 className="mt-2 font-display text-3xl font-extrabold">Snap your receipt</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-soft">
            One photo after you shop. We check off what you bought, log what you really paid and saved, and keep this store&apos;s prices honest for everyone near you.
          </p>
          <ReceiptScanner variant="hero" className="mt-6" />
          <p className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/90 px-3 py-1 text-xs text-ink-soft">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-leaf-600" />
            Free on every plan. We read the photo and throw it away; only the item lines are kept.
          </p>
        </div>
      </div>

      {real.trips > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label="Real savings" value={fmtMoney(real.savingsCents)} hint="from receipts" tone="green" />
          <Stat label="Spent" value={fmtMoney(real.spentCents)} hint="tax included" />
          <Stat label="Trips" value={real.trips} hint="with a receipt" />
        </div>
      )}

      {rows.length > 0 && (
        <section className="card overflow-hidden">
          <header className="flex items-center justify-between border-b border-dashed border-line-strong bg-surface-2 px-4 py-3">
            <h2 className="inline-flex items-center gap-2 font-display text-base font-bold">
              <Receipt className="h-4 w-4 text-leaf-700" />Your scans
            </h2>
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">
              {rows.length} {rows.length === 1 ? "receipt" : "receipts"}
            </span>
          </header>
          <div className="divide-y divide-dashed divide-line">
            {rows.map((r) => (
              <Link key={r.id} href={`/app/receipts/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3.5 text-sm transition hover:bg-paper-2/60">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-bold">{r.chainName ?? r.storeName ?? "Receipt"}</span>
                    {r.status === "scanned" ? (
                      <span className="badge-amber">Not finished</span>
                    ) : (
                      <span className="badge-green">Reconciled</span>
                    )}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-ink-soft">
                    {new Date(r.purchasedAt ?? r.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · {Number(r.itemCount)} items
                  </span>
                </span>
                <span className="flex items-center gap-2 font-mono font-bold tabular-nums">
                  {fmtMoney(r.totalCents)}
                  <ChevronRight className="h-4 w-4 text-ink-soft" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}