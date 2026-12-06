import { route, json, fail } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { flyerFileToCircular } from "@/lib/ingest/pdf";
import { upsertCircular } from "@/lib/ingest/pipeline";
import { geocodeZip } from "@/lib/ingest/geocode";

export const maxDuration = 300;

/** Upload a PDF or image flyer for a retailer that is not on any circular network. */
export const POST = route(async (req) => {
  await requireAdmin();
  const form = await req.formData();
  const file = form.get("file");
  const chain = String(form.get("chain") || "").trim();
  const zip = String(form.get("zip") || "").trim();
  if (!(file instanceof File)) return fail(400, "Attach a PDF or image file");
  if (!chain) return fail(400, "Store / chain name is required");
  if (!/^\d{5}$/.test(zip)) return fail(400, "ZIP is required");
  if (file.size > 25 * 1024 * 1024) return fail(413, "File too large (25 MB max)");
  const log: string[] = [];
  const buffer = Buffer.from(await file.arrayBuffer());
  const parsed = await flyerFileToCircular({ buffer, mimeType: file.type, filename: file.name, chainLabel: chain, zip, log: (m) => log.push(m) });
  const center = await geocodeZip(zip);
  const stats = await upsertCircular(parsed.circular, center, (m) => log.push(m));
  return json({ method: parsed.method, textLength: parsed.textLength, ...stats, parsedItems: parsed.circular.items.length, log, sample: parsed.circular.items.slice(0, 8) });
});
