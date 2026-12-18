import { route, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { applyReceipt } from "@/lib/services/receipts";

/** Finish the trip from the receipt: check off what was bought, record real totals and savings, make the share card. */
export const POST = route<{ id: string }>(async (_req, { params }) => {
  const v = await requireMember("scan receipts");
  const r = await applyReceipt(v.household.id, v.user.id, params.id);
  return json({ ...r, shareUrl: `/share/${r.shareSlug}` });
});
