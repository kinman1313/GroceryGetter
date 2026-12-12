import { notFound } from "next/navigation";
import { requireViewer } from "@/lib/auth";
import { receiptView } from "@/lib/services/receipts";
import { UserError } from "@/lib/services/users";
import { ReceiptResult } from "@/components/ReceiptResult";

export const metadata = { title: "Your receipt" };

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const v = await requireViewer();
  const { id } = await params;
  let view;
  try { view = await receiptView(v.household.id, id); } catch (e) { if (e instanceof UserError) notFound(); throw e; }
  const { receipt, recon, items, target, tripSlug } = view;
  const labels = Object.fromEntries(items.map((i) => [i.id, i.label]));
  return (
    <ReceiptResult
      receipt={{ id: receipt.id, status: receipt.status, method: receipt.method, chainName: receipt.chainName ?? receipt.storeName, purchasedAt: receipt.purchasedAt ?? receipt.createdAt, parts: receipt.parts, pricesRecorded: receipt.pricesRecorded, subtotalCents: receipt.subtotalCents }}
      recon={recon}
      labels={labels}
      notBought={recon.notBought.map((i) => labels[i]).filter(Boolean)}
      target={target}
      shareUrl={tripSlug ? `/share/${tripSlug}` : null}
    />
  );
}
