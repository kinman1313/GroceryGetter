import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { decodeFiles, listReceipts, scanReceipt } from "@/lib/services/receipts";

/** Reading a photo with Claude (or OCR) takes 5-30 s. */
export const maxDuration = 60;

/** Scan a receipt. Free for everyone: every receipt makes the price data better. The photo is read in memory and never stored. */
export const POST = route(async (req) => {
  const v = await requireMember("scan receipts");
  const input = await body(req, z.object({
    files: z.array(z.object({ mime: z.string().max(40), data: z.string().max(5_000_000) })).min(1).max(4),
    receiptId: z.string().max(64).nullable().optional(),
  }));
  const r = await scanReceipt({ userId: v.user.id, householdId: v.household.id, zip: v.profile.zip }, decodeFiles(input.files), { receiptId: input.receiptId ?? null });
  return json({ id: r.id, url: `/app/receipts/${r.id}` });
});

export const GET = route(async () => {
  const v = await requireMember("scan receipts");
  return json({ receipts: await listReceipts(v.household.id) });
});
