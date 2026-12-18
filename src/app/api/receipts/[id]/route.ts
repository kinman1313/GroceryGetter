import { route, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { deleteReceipt, receiptView } from "@/lib/services/receipts";

export const GET = route<{ id: string }>(async (_req, { params }) => {
  const v = await requireMember("scan receipts");
  const view = await receiptView(v.household.id, params.id);
  return json({ receipt: view.receipt, reconciliation: view.recon, target: view.target, shareUrl: view.tripSlug ? `/share/${view.tripSlug}` : null });
});

/** Delete a scan: its lines, and the prices it added to history. */
export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  const v = await requireMember("scan receipts");
  await deleteReceipt(v.household.id, params.id);
  return json({ ok: true });
});
