import { currentCircularWeek, type RawCircular, type RawCircularItem } from "./types";

/**
 * OCR / text pipeline for retailers that only publish a PDF or image flyer.
 *  - PDFs: text layer via pdf-parse.
 *  - Images (png/jpg/webp): tesseract.js OCR (lazy-loaded, ~10 s cold start).
 * Lines are then segmented into "item + price" pairs by a tolerant grammar.
 */
export type ParsedFlyerLine = { name: string; priceText: string; currentPrice: number | null; prePriceText: string | null; postPriceText: string | null };

const PRICE_RE = /(?:(\d+)\s*(?:for|\/)\s*)?\$\s?(\d{1,3}(?:\.\d{2})?)|(\d{2})\s?¢|(\d+\.\d{2})(?=\s*(?:\/?\s*(?:lb|ea|each)|\b))/i;
const QUALIFIER_RE = /\b(\/?\s*lb\.?|per lb|each|ea\.?|with card|w\/ card|digital coupon|limit \d+|bogo|buy one get one|free|when you buy \d+|must buy \d+)\b/gi;

export function parseFlyerText(text: string): ParsedFlyerLine[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length > 2);
  const out: ParsedFlyerLine[] = [];
  let pendingName: string | null = null;
  for (const line of lines) {
    const m = PRICE_RE.exec(line) ?? bogoMatch(line);
    if (!m) {
      // Carry product names that sit on the line above their price (very common in OCR output).
      if (/[a-z]{3,}/i.test(line) && line.length < 80) pendingName = line;
      continue;
    }
    const before = line.slice(0, m.index).trim();
    const after = line.slice(m.index + m[0].length).trim();
    let name = before.length >= 3 ? before : pendingName ?? "";
    name = name.replace(/[|•·]+$/, "").trim();
    if (!name || !/[a-z]{3,}/i.test(name)) { pendingName = null; continue; }
    const multi = m[1] ? Number(m[1]) : null;
    const dollars = m[2] ? Number(m[2]) : m[4] ? Number(m[4]) : null;
    const cents = m[3] ? Number(m[3]) / 100 : null;
    const price = dollars ?? cents;
    const quals = [...(after.match(QUALIFIER_RE) || []), ...(before.match(QUALIFIER_RE) || [])].map((q) => q.toLowerCase());
    const perLb = quals.some((q) => /lb/.test(q));
    const bogo = /bogo|buy one get one/i.test(line);
    out.push({
      name: name.replace(QUALIFIER_RE, "").replace(/\s+/g, " ").trim(),
      priceText: m[0],
      currentPrice: bogo ? null : price,
      prePriceText: bogo ? "Buy One Get One" : multi ? `${multi} for` : null,
      postPriceText: [perLb ? "/lb" : null, bogo ? "FREE" : null, ...quals.filter((q) => !/lb/.test(q))].filter(Boolean).join(" ") || null,
    });
    pendingName = null;
  }
  return dedupe(out);
}

/** "Kraft Cheese 8 oz  BOGO FREE" prints no price: synthesize a match so the item is still captured. */
function bogoMatch(line: string): RegExpExecArray | null {
  const b = /\b(bogo|buy one,? get one)\b/i.exec(line);
  if (!b) return null;
  const arr = [b[0], undefined, undefined, undefined, undefined] as unknown as RegExpExecArray;
  arr.index = b.index; arr.input = line;
  return arr;
}

function dedupe(lines: ParsedFlyerLine[]) {
  const seen = new Set<string>();
  return lines.filter((l) => {
    const k = `${l.name.toLowerCase()}|${l.priceText}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export async function extractTextFromPdf(buf: Buffer): Promise<{ text: string; pages: number }> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  try {
    const res = await parser.getText();
    return { text: res.text || "", pages: res.total ?? 0 };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

export async function ocrImage(buf: Buffer, log: (m: string) => void = () => {}): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { logger: (m) => { if (m.status === "recognizing text" && Math.round(m.progress * 100) % 25 === 0) log(`OCR ${Math.round(m.progress * 100)}%`); } });
  try {
    const { data } = await worker.recognize(buf);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

export async function flyerFileToCircular(opts: { buffer: Buffer; mimeType: string; filename: string; chainLabel: string; zip: string; log?: (m: string) => void }): Promise<{ circular: RawCircular; textLength: number; method: "pdf-text" | "ocr" }> {
  const log = opts.log ?? (() => {});
  let text = "";
  let method: "pdf-text" | "ocr" = "pdf-text";
  if (opts.mimeType === "application/pdf" || /\.pdf$/i.test(opts.filename)) {
    const r = await extractTextFromPdf(opts.buffer);
    text = r.text;
    log(`PDF: ${r.pages} pages, ${text.length} chars of text layer`);
    if (text.replace(/\s/g, "").length < 40) {
      throw new Error("This PDF has no text layer (it is a scanned image). Export each page as PNG/JPG and upload those for OCR.");
    }
  } else if (/^image\//.test(opts.mimeType) || /\.(png|jpe?g|webp|bmp|tiff?)$/i.test(opts.filename)) {
    method = "ocr";
    text = await ocrImage(opts.buffer, log);
    log(`OCR: ${text.length} chars recognized`);
  } else {
    throw new Error(`Unsupported flyer file type: ${opts.mimeType || opts.filename}`);
  }
  const lines = parseFlyerText(text);
  const week = currentCircularWeek();
  const items: RawCircularItem[] = lines.map((l, i) => ({
    externalId: `${opts.chainLabel}:${week.weekKey}:${i}:${l.name.slice(0, 24)}`.toLowerCase().replace(/\s+/g, "_"),
    name: l.name,
    currentPrice: l.currentPrice,
    prePriceText: l.prePriceText,
    postPriceText: l.postPriceText,
    saleStory: null,
    flippCategory: null,
    imageUrl: null,
  }));
  return {
    method,
    textLength: text.length,
    circular: { source: "pdf", externalId: `${opts.chainLabel}:${week.weekKey}:${opts.zip}`.toLowerCase().replace(/\s+/g, "_"), chainLabel: opts.chainLabel, title: `${opts.chainLabel} flyer (${opts.filename})`, validFrom: week.start, validTo: week.end, items },
  };
}
