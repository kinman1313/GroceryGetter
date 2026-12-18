import Link from "next/link";
import { ChevronRight, ShieldCheck } from "lucide-react";
import { requireViewer } from "@/lib/auth";
import { listReceipts, receiptSavings } from "@/lib/services/receipts";
import { ReceiptScanner } from "@/components/ReceiptScanner";
import { GuestWall } from "@/components/GuestPrompts";
import { Stat } from "@/components/ui";
import { fmtMoney } from "@/lib/client";

export const metadata = { title: "Receipts" };

export default async function ReceiptsPage() {
  const v = await requireViewer();
  if (v.isGuest) return <GuestWall title="Snap your receipt" body="Scanning a receipt logs what you really paid and saved, and it needs an account to keep. Create a free account and your first scan is one photo away." />;
  const [rows, real] = await Promise.all([listReceipts(v.household.id), receiptSavings(v.household.id)]);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="card p-6 text-center sm:p-8">
        <h1 className="text-2xl font-bold">Snap your receipt</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">One photo after you shop. We check off what you bought, log what you really paid and saved, and keep this store&apos;s prices honest for everyone near you.</p>
        <ReceiptScanner variant="hero" className="mt-5" />
        <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-ink-soft"><ShieldCheck className="h-3.5 w-3.5" />Free on every plan. We read the photo and throw it away; only the item lines are kept.</p>
      </div>
      {real.trips > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <Stat label="Real savings" value={fmtMoney(real.savingsCents)} hint="from receipts" tone="green" />
          <Stat label="Spent" value={fmtMoney(real.spentCents)} hint="tax included" />
          <Stat label="Trips" value={real.trips} hint="with a receipt" />
        </div>
      )}
      {rows.length > 0 && (
        <section className="card divide-y divide-line">
          <h2 className="px-4 py-3 text-sm font-bold">Your scans</h2>
          {rows.map((r) => (
            <Link key={r.id} href={`/app/receipts/${r.id}`} className="flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-paper-2">
              <span className="min-w-0">
                <span className="block truncate font-medium">{r.chainName ?? r.storeName ?? "Receipt"}</span>
                <span className="text-xs text-ink-soft">{new Date(r.purchasedAt ?? r.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} · {Number(r.itemCount)} items{r.status === "scanned" ? " · not finished" : ""}</span>
              </span>
              <span className="flex items-center gap-2 tabular-nums">{fmtMoney(r.totalCents)}<ChevronRight className="h-4 w-4 text-ink-soft" /></span>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
