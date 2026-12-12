import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { env } from "@/lib/env";
import { extractTextFromPdf, ocrImage } from "@/lib/ingest/pdf";
import { mergeReceipts, parseReceiptText, receiptDate, type ParsedReceipt } from "./parse";

/**
 * Reading a receipt photo or e-receipt into a ParsedReceipt.
 *  1. Claude (when ANTHROPIC_API_KEY is set): reads the photo like a person would, which copes with creases,
 *     shadows, abbreviations and discounts printed under their item. Several photos are parts of one long receipt.
 *  2. Otherwise, or if that fails: a PDF's text layer, or tesseract OCR on the photo, then the text grammar in parse.ts.
 * The file bytes live only in memory for this request; nothing here stores them.
 */
export type ReceiptFile = { mime: string; data: Buffer };
export type ReadMethod = "ai" | "ocr" | "pdf-text";

export class NotAReceiptError extends Error {}

const AiReceipt = z.object({
  isReceipt: z.boolean().describe("False when the image is not a store receipt (or is unreadable)."),
  storeName: z.string().nullable().describe("The store or chain as printed, e.g. 'Kroger', 'ALDI', 'Walmart Supercenter'."),
  storeZip: z.string().nullable().describe("5-digit ZIP from the store address, if printed."),
  purchaseDate: z.string().nullable().describe("Purchase date as YYYY-MM-DD, if printed."),
  items: z.array(z.object({
    printed: z.string().describe("The item line exactly as printed."),
    name: z.string().describe("Plain-English product name with brand, abbreviations expanded, e.g. 'Great Value whole milk' for 'GV WHL MLK'."),
    sizeText: z.string().nullable().describe("Package size if the receipt states or the abbreviation clearly implies it, e.g. '1 gal', '18 ct', '16 oz'. Null if unknown; never guess."),
    quantity: z.number().describe("Packages bought on this line (1 if sold by weight)."),
    weightLb: z.number().nullable().describe("Pounds, when sold by weight."),
    price: z.number().describe("Dollars printed for this line before any discount (quantity x unit price)."),
    discount: z.number().describe("Dollars of savings, coupons or card discounts printed for this line (positive number, 0 if none)."),
    isFood: z.boolean().describe("False for bags, deposits, household goods, alcohol, gift cards and other non-grocery lines."),
  })).describe("Every purchased item line in order. Do not include discount lines as items; fold them into the item above."),
  subtotal: z.number().nullable(),
  tax: z.number().nullable(),
  total: z.number().nullable().describe("Amount charged, tax included."),
  youSaved: z.number().nullable().describe("The 'You saved' / 'Total savings' amount printed on the receipt, if any."),
});

const SYSTEM = "You read grocery store receipts for a budgeting app and transcribe them into structured data. Transcribe faithfully: copy prices exactly as printed, never invent items, sizes or prices, and use null when something is not printed or not legible. Several images are consecutive parts of one long receipt: list overlapping lines once.";

const dollars = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100));

export async function readWithClaude(files: ReceiptFile[], opts: { timeoutMs?: number; now?: number } = {}): Promise<ParsedReceipt | null> {
  if (!env.anthropic.enabled) return null;
  const client = new Anthropic({ apiKey: env.anthropic.apiKey, timeout: opts.timeoutMs ?? 55000, maxRetries: 1 });
  const content: Anthropic.ContentBlockParam[] = files.map((f) => f.mime === "application/pdf"
    ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: f.data.toString("base64") } }
    : { type: "image" as const, source: { type: "base64" as const, media_type: imageType(f.mime), data: f.data.toString("base64") } });
  content.push({ type: "text", text: files.length > 1 ? `These ${files.length} images are one receipt, top to bottom. Transcribe it.` : "Transcribe this receipt." });
  try {
    const msg = await client.messages.parse({
      model: env.anthropic.receiptModel,
      max_tokens: 16000,
      system: SYSTEM,
      messages: [{ role: "user", content }],
      output_config: { format: zodOutputFormat(AiReceipt), effort: "low" },
    });
    if (msg.stop_reason === "refusal" || !msg.parsed_output) return null;
    const r = msg.parsed_output;
    if (!r.isReceipt) throw new NotAReceiptError("That doesn't look like a store receipt.");
    const date = r.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(r.purchaseDate) ? Date.parse(`${r.purchaseDate}T12:00:00Z`) : null;
    const now = opts.now ?? Date.now();
    return {
      storeName: r.storeName?.trim() || null,
      storeZip: r.storeZip && /^\d{5}$/.test(r.storeZip.trim()) ? r.storeZip.trim() : null,
      purchasedAt: date && date <= now + 2 * 86400000 && date >= now - 400 * 86400000 ? date : receiptDate(r.items.map((i) => i.printed).join("\n"), now),
      items: r.items.filter((i) => i.price > 0 && i.price < 500).map((i) => {
        const priceCents = Math.round(i.price * 100);
        const size = i.sizeText?.trim() || null;
        return {
          raw: i.printed.trim(), name: [i.name, size].filter(Boolean).join(" ").replace(/\s+/g, " ").trim().toLowerCase(),
          qty: i.weightLb ? 1 : Math.max(1, Math.round(i.quantity || 1)), weightLb: i.weightLb && i.weightLb > 0 ? i.weightLb : null, sizeText: size,
          priceCents, discountCents: Math.min(priceCents, Math.max(0, Math.round((i.discount || 0) * 100))), isFood: i.isFood,
        };
      }),
      subtotalCents: dollars(r.subtotal), taxCents: dollars(r.tax), totalCents: dollars(r.total), printedSavingsCents: dollars(r.youSaved),
    };
  } catch (e) {
    if (e instanceof NotAReceiptError) throw e;
    console.warn("[receipts] Claude read failed, falling back to OCR:", (e as Error).message);
    return null;
  }
}

function imageType(mime: string): "image/jpeg" | "image/png" | "image/webp" | "image/gif" {
  return mime === "image/png" || mime === "image/webp" || mime === "image/gif" ? mime : "image/jpeg";
}

/** Text of one file without AI: a PDF's text layer or OCR. */
export async function fileText(f: ReceiptFile): Promise<{ text: string; method: ReadMethod }> {
  if (f.mime === "application/pdf") {
    const { text } = await extractTextFromPdf(f.data);
    if (text.replace(/\s/g, "").length < 20) throw new NotAReceiptError("That PDF has no readable text. Take a photo of the receipt instead.");
    return { text, method: "pdf-text" };
  }
  return { text: await ocrImage(f.data), method: "ocr" };
}

export async function readReceipt(files: ReceiptFile[], opts: { now?: number } = {}): Promise<{ receipt: ParsedReceipt; method: ReadMethod }> {
  const ai = await readWithClaude(files, opts);
  if (ai && ai.items.length) return { receipt: ai, method: "ai" };
  let merged: ParsedReceipt | null = null;
  let method: ReadMethod = "ocr";
  for (const f of files) {
    const t = await fileText(f);
    method = t.method;
    const part = parseReceiptText(t.text, opts);
    merged = merged ? mergeReceipts(merged, part) : part;
  }
  if (!merged || !merged.items.length) throw new NotAReceiptError("We couldn't read any items. Try again in good light, flat, with the whole receipt in the frame.");
  return { receipt: merged, method };
}
