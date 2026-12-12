/**
 * Reading a grocery receipt's text (from OCR or an e-receipt PDF) into items and totals.
 *
 * Register tape is terse and inconsistent across chains, so this is a tolerant grammar rather than a template per
 * store. It knows the common shapes:
 *   "GV WHL MLK GAL       007874235186 F   3.48 N"   name, UPC, tax flags, price
 *   "SC KROGER SAVINGS               0.50-"           a discount on the line above
 *   "2 @ 1.99"  /  "2.31 lb @ 0.58 /lb"               quantity and weight lines next to their item
 *   "SUBTOTAL / TAX / TOTAL / YOU SAVED"              totals
 * Anything it is not sure about is left out rather than guessed: a missing line costs a little coverage, a wrong one
 * would put a wrong price into history.
 *
 * Pure: no database or network. The Claude reader (read.ts) produces the same ParsedReceipt shape.
 */

export type ReceiptItem = {
  /** The line as printed (after whitespace cleanup). */
  raw: string;
  /** Best plain-English name for matching: abbreviations expanded, codes and tax flags removed. */
  name: string;
  /** Packages bought on this line (1 for an item sold by weight). */
  qty: number;
  /** Pounds, when the line was sold by weight. */
  weightLb: number | null;
  /** Package size as printed, e.g. "1 gal" or "16 oz", when the receipt or the reader states one. */
  sizeText: string | null;
  /** Price printed for the line, before any discount applied to it (cents). */
  priceCents: number;
  /** Savings, coupons and card discounts applied to this line (cents, positive). */
  discountCents: number;
  /** False for things a grocery receipt also carries: bag fees, deposits, household goods. Unknown counts as food. */
  isFood: boolean;
};

export type ParsedReceipt = {
  storeName: string | null;
  storeZip: string | null;
  /** Purchase time (ms), when a date could be read. */
  purchasedAt: number | null;
  items: ReceiptItem[];
  subtotalCents: number | null;
  taxCents: number | null;
  totalCents: number | null;
  /** "You saved $X" printed at the bottom (cents). */
  printedSavingsCents: number | null;
};

/** A dollar amount at the end of a line, with optional "-" (credit) and tax-flag letters after it. */
const TRAILING_MONEY = /(-)?\$?\s?(\d{1,4}(?:,\d{3})*[.,]\d{2})\s?(-|CR)?(?:\s+[A-Z*]{1,3})?\s*$/i;
/** Words that make a line a discount even without a minus sign. Weaker ones (BONUS, MEMBER, OFF) count only on a credit line. */
const STRONG_DISCOUNT = /\b(SAVINGS?|SAVED|DISCOUNT|DISC|COUPON|CPN|PROMO|MFR|PRICE ?CUT|MARKDOWN)\b/i;
const IGNORE_WORDS = /\b(VISA|MASTERCARD|MASTER CARD|AMEX|DISCOVER|DEBIT|CREDIT|CASH|CHANGE|TEND(?:ERED)?|AUTH|APPROVAL|APPROVED|REF ?#|TRANS|TERMINAL|ACCOUNT|ACCT|CARD ?#|CHIP|CONTACTLESS|EBT|SNAP|POINTS|FUEL ?POINTS|BALANCE|ITEMS? SOLD|NUMBER OF ITEMS|TC ?#|ST ?#|OP ?#|TE ?#|TR ?#|CASHIER|REGISTER|STORE ?#|THANK|RETURN|SURVEY|RECEIPT|PAYMENT|PURCHASE|SIGNATURE|AID|MID|TID|PIN|REWARD ?ID|PHONE|TEL|WWW|\.COM)\b/i;
const NON_FOOD_LINE = /\b(BAG FEE|BAGS?|BOTTLE DEP|DEPOSIT|CRV|PAPER TOWELS?|BATH TISSUE|TOILET|DETERGENT|BLEACH|DISH SOAP|TRASH BAGS?|FOIL|DIAPERS?|SHAMPOO|TOOTHPASTE|BATTER(?:Y|IES)|PROPANE|CHARCOAL|GIFT CARD|LOTTERY|LOTTO|STAMPS)\b/i;

/** Common register abbreviations → words the product matcher knows. Applied token by token. */
const ABBREVIATIONS: Record<string, string> = {
  WHL: "whole", WHOL: "whole", MLK: "milk", "2%MLK": "2% milk", "1%MLK": "1% milk", HMLK: "milk", FF: "fat free", RF: "reduced fat",
  GV: "great value", KRO: "kroger", KRG: "kroger", HEB: "heb", SS: "simple truth", MM: "members mark", KS: "kirkland",
  CHKN: "chicken", CHIX: "chicken", CKN: "chicken", BRST: "breast", BRSTS: "breasts", BNLS: "boneless", BNL: "boneless", SKNLS: "skinless", SKLS: "skinless",
  THGH: "thigh", THGHS: "thighs", DRMSTK: "drumsticks", WNGS: "wings", GRD: "ground", GRND: "ground", GR: "ground", BF: "beef", BEEF: "beef", TKY: "turkey", TRKY: "turkey",
  PRK: "pork", CHP: "chops", CHPS: "chips", SAUS: "sausage", SSG: "sausage", BCN: "bacon", SLMN: "salmon", TILAP: "tilapia", TLPA: "tilapia", SHRMP: "shrimp", TUNA: "tuna",
  LG: "large", LRG: "large", MED: "medium", SM: "small", XL: "extra large", EGG: "eggs", EGGS: "eggs", DZ: "dozen", DOZ: "dozen",
  BRD: "bread", WHT: "white", WW: "whole wheat", BNS: "buns", TORT: "tortillas", TORTS: "tortillas", TORTLA: "tortillas", BAGL: "bagels",
  CHS: "cheese", CHEES: "cheese", CHED: "cheddar", CHDR: "cheddar", SHRD: "shredded", SHRED: "shredded", MOZZ: "mozzarella", MOZ: "mozzarella", PARM: "parmesan", AMER: "american",
  YGRT: "yogurt", YOG: "yogurt", YOGRT: "yogurt", GRK: "greek", BTR: "butter", BUTR: "butter", MARG: "margarine", CRM: "cream", SR: "sour", CTG: "cottage",
  PB: "peanut butter", PNT: "peanut", PNUT: "peanut", JLY: "jelly", HNY: "honey",
  TOM: "tomatoes", TOMS: "tomatoes", TOMATO: "tomatoes", POT: "potatoes", POTS: "potatoes", POTATO: "potatoes", RUSS: "russet", RSST: "russet", SWT: "sweet",
  ONION: "onions", ONIONS: "onions", ONIN: "onions", YLW: "yellow", YEL: "yellow", GRN: "green", RD: "red", BNNA: "bananas", BAN: "bananas", BANANA: "bananas", BANANAS: "bananas",
  APPL: "apples", APLS: "apples", STRWB: "strawberries", STRAWB: "strawberries", STRWBRY: "strawberries", BLUEB: "blueberries", BLUBRY: "blueberries", BLBRY: "blueberries",
  BROC: "broccoli", BRCLI: "broccoli", LETT: "lettuce", LTTC: "lettuce", ROM: "romaine", ROMN: "romaine", SPIN: "spinach", SPNCH: "spinach", CRT: "carrots", CRTS: "carrots", CARR: "carrots",
  CUKE: "cucumber", CUC: "cucumber", PEPR: "peppers", PPR: "peppers", AVO: "avocado", AVOC: "avocado", AVOS: "avocados", LMN: "lemons", LIM: "limes", GRPS: "grapes", CLRY: "celery", GRLC: "garlic",
  SPAG: "spaghetti", PSTA: "pasta", PST: "pasta", RCE: "rice", BLK: "black", PNTO: "pinto", CND: "canned",
  OJ: "orange juice", JCE: "juice", JC: "juice", CRL: "cereal", CER: "cereal", OATML: "oatmeal", OTML: "oatmeal",
  FRZ: "frozen", FZN: "frozen", VEG: "vegetables", VEGS: "vegetables", VGTBL: "vegetables", ORG: "organic", ORGNC: "organic",
  CRKR: "crackers", CKY: "cookies", COFF: "coffee", COF: "coffee", WTR: "water", SDA: "soda", SPRKL: "sparkling",
  GAL: "gal", HG: "half gallon", QT: "qt", PT: "pt", OZ: "oz", LB: "lb", LBS: "lb", CT: "ct", PK: "pk", EA: "ea",
};

/** Turn register shorthand into words the catalog matcher understands: "GV WHL MLK GAL" → "great value whole milk 1 gal". */
export function expandReceiptName(text: string): string {
  const tokens = text.replace(/[^A-Za-z0-9%./&' -]+/g, " ").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const up = t.toUpperCase();
    // A bare size unit with no number before it ("MILK GAL") means one of it.
    const prev = out[out.length - 1];
    const prevIsNumber = prev != null && /^\d+(?:\.\d+)?$/.test(prev);
    if (["GAL", "GALLON", "QT", "QUART", "PT", "PINT", "LB", "LBS", "DZ", "DOZ", "DOZEN", "HG"].includes(up) && !prevIsNumber) {
      out.push(up === "HG" ? "0.5 gal" : `1 ${ABBREVIATIONS[up] || up.toLowerCase()}`);
      continue;
    }
    // Glued size: "18CT", "16OZ", "2LB".
    const glued = /^(\d+(?:\.\d+)?)(OZ|LB|LBS|CT|PK|GAL|QT|PT|FLOZ|ML|L|G|KG|DZ)$/i.exec(t);
    if (glued) { out.push(glued[1], ABBREVIATIONS[glued[2].toUpperCase()] ?? glued[2].toLowerCase()); continue; }
    const mapped = ABBREVIATIONS[up];
    if (mapped != null) { if (mapped) out.push(mapped); continue; }
    out.push(t.toLowerCase());
  }
  return out.join(" ").replace(/\s+/g, " ").trim();
}

const cents = (s: string) => Math.round(parseFloat(s.replace(/,(?=\d{3})/g, "").replace(",", ".")) * 100);
const clean = (l: string) => l.replace(/\t/g, " ").replace(/[ ]{2,}/g, "  ").trim();

/** Drop codes, tax flags and register noise from an item line's name part. */
function nameOf(text: string): string {
  return text
    .replace(/\b\d{6,}[A-Z]{0,2}\b/gi, " ") // UPC / PLU codes, sometimes with flag letters glued on
    .replace(/^\s*\d{1,3}\s+(?=[A-Z])/i, " ") // leading department / sequence number
    .replace(/\s(?!(?:LB|OZ|CT|PK|EA|QT|PT|DZ|ML|KG|G|L)\b)[A-Z*]{1,2}\s*$/i, " ") // trailing tax flag left behind (not a size unit)
    .replace(/[@#*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const QTY_LINE = /^(\d{1,3})\s*@\s*(?:(\d+)\s*\/\s*)?\$?(\d{1,4}[.,]\d{2})(?:\s*(?:EA|EACH))?\b/i;
const WEIGHT_LINE = /(\d{1,3}[.,]\d{1,3})\s*(?:LB|LBS|#)\s*@\s*(?:\d+\s*LB\s*\/\s*)?\$?\s?(\d{1,3}[.,]\d{2})\s*\/?\s*(?:LB)?/i;
const DATE_RE = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})\b/;
const ZIP_RE = /\b([A-Z]{2})[ ,]+(\d{5})(?:-\d{4})?\b/;

/** Purchase date from receipt text; two-digit years are this century. Returns noon UTC that day, or null. */
export function receiptDate(text: string, now = Date.now()): number | null {
  for (const line of text.split(/\r?\n/)) {
    const m = DATE_RE.exec(line);
    if (!m) continue;
    const month = Number(m[1]), day = Number(m[2]);
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    if (month < 1 || month > 12 || day < 1 || day > 31) continue;
    const t = Date.UTC(year, month - 1, day, 12);
    if (t > now + 2 * 86400000 || t < now - 400 * 86400000) continue; // a date that cannot be this receipt's
    return t;
  }
  return null;
}

export function parseReceiptText(text: string, opts: { now?: number } = {}): ParsedReceipt {
  const lines = text.split(/\r?\n/).map(clean).filter((l) => l.length >= 2);
  const out: ParsedReceipt = { storeName: null, storeZip: null, purchasedAt: receiptDate(text, opts.now), items: [], subtotalCents: null, taxCents: null, totalCents: null, printedSavingsCents: null };

  // Header: the store is named in the first lines, its ZIP usually in the address under it.
  const header = lines.slice(0, 8);
  out.storeName = header.find((l) => /[A-Z]{3,}/i.test(l) && !TRAILING_MONEY.test(l) && !DATE_RE.test(l)) ?? null;
  for (const l of lines.slice(0, 12)) { const z = ZIP_RE.exec(l.toUpperCase()); if (z) { out.storeZip = z[2]; break; } }

  let pendingQty: { qty: number; unitCents: number } | null = null;
  let pendingWeight: { lb: number; perLbCents: number } | null = null;
  let pendingName: string | null = null;
  let afterTotal = false;
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
  const push = (raw: string, name: string, amount: number, extra: Partial<ReceiptItem> = {}) => {
    if (pendingQty && extra.qty == null && near(Math.round(pendingQty.qty * pendingQty.unitCents), amount, 2)) extra.qty = pendingQty.qty;
    if (pendingWeight && extra.weightLb == null && near(Math.round(pendingWeight.lb * pendingWeight.perLbCents), amount, 3)) extra.weightLb = pendingWeight.lb;
    pendingQty = null; pendingWeight = null; pendingName = null;
    out.items.push(item(raw, name, amount, extra));
  };

  for (const line of lines) {
    const up = line.toUpperCase();
    const money = TRAILING_MONEY.exec(line);

    // Totals.
    if (money) {
      const amount = cents(money[2]);
      const label = line.slice(0, money.index).toUpperCase();
      if (/\b(YOU SAVED|TOTAL SAVINGS|YOUR SAVINGS|SAVINGS TODAY|TODAY'?S SAVINGS|TOTAL SAVED|YOU SAVE)\b/.test(label)) { out.printedSavingsCents = (out.printedSavingsCents ?? 0) + amount; continue; }
      if (/\bSUB\s?-?TOTAL\b/.test(label)) { out.subtotalCents = amount; continue; }
      if (/\b(TAX|TAXES|HST|GST)\b/.test(label) && !/\b(TAXABLE|INCL)/.test(label)) { out.taxCents = (out.taxCents ?? 0) + amount; continue; }
      if (/\b(TOTAL|BALANCE DUE|AMOUNT DUE|AMT DUE)\b/.test(label) && !/\b(ITEMS?|COUPONS?|SAVINGS|POINTS|NUMBER)\b/.test(label)) {
        if (out.totalCents == null) out.totalCents = amount;
        afterTotal = true;
        continue;
      }
    }
    if (afterTotal) continue; // tender, change and card lines follow the total
    if (IGNORE_WORDS.test(up) && !STRONG_DISCOUNT.test(up)) continue;

    // "2 @ 1.99" / "2 @ 2/4.00": the quantity of the item above (when its price matches) or below.
    const q = QTY_LINE.exec(line);
    if (q && !/[A-Z]{3,}/i.test(line.slice(0, q.index))) {
      const qty = Number(q[1]);
      const unit = q[2] ? cents(q[3]) / Number(q[2]) : cents(q[3]);
      const trailing = TRAILING_MONEY.exec(line.slice(q.index + q[0].length));
      const prev = out.items[out.items.length - 1];
      if (trailing && pendingName) { push(line, pendingName, cents(trailing[2]), { qty }); continue; }
      if (prev && prev.qty === 1 && near(prev.priceCents, Math.round(qty * unit), 2)) { prev.qty = qty; continue; }
      pendingQty = { qty, unitCents: unit };
      continue;
    }

    // "2.31 lb @ 0.58 /lb": the weight of the item above or below, or a whole line when a name and price are on it.
    const w = WEIGHT_LINE.exec(line);
    if (w) {
      const lb = parseFloat(w[1].replace(",", "."));
      const perLb = cents(w[2]);
      const namePart = nameOf(line.slice(0, w.index));
      const trailing = TRAILING_MONEY.exec(line.slice(w.index + w[0].length));
      const prev = out.items[out.items.length - 1];
      if (trailing && /[A-Z]{3,}/i.test(namePart)) { push(line, namePart, cents(trailing[2]), { weightLb: lb }); continue; }
      if (trailing && pendingName) { push(line, pendingName, cents(trailing[2]), { weightLb: lb }); continue; }
      if (prev && prev.weightLb == null && near(prev.priceCents, Math.round(lb * perLb), 3)) { prev.weightLb = lb; continue; }
      pendingWeight = { lb, perLbCents: perLb };
      continue;
    }

    if (!money) {
      // A name printed on its own line, with its price on the next ("BANANAS" / "2.31 lb @ 0.58 /lb  1.34").
      const n = nameOf(line);
      pendingName = /[A-Z]{3,}/i.test(n) && !DATE_RE.test(line) ? n : null;
      continue;
    }
    const amount = cents(money[2]);
    const isCredit = Boolean(money[1] || money[3]);
    const label = line.slice(0, money.index);

    // Discounts apply to the item above them.
    if (isCredit || STRONG_DISCOUNT.test(label)) {
      const prev = out.items[out.items.length - 1];
      if (prev && amount > 0 && prev.discountCents + amount <= prev.priceCents) prev.discountCents += amount;
      pendingName = null;
      continue;
    }

    let name = nameOf(label);
    // "WT 7.58" / "7.58 B" under a name printed on its own line.
    if (!/[A-Z]{3,}/i.test(name) && pendingName) name = pendingName;
    if (!/[A-Z]{3,}/i.test(name) || amount <= 0 || amount > 50000) { pendingName = null; continue; }
    push(line, name, amount);
  }
  return out;
}

function item(raw: string, label: string, priceCents: number, extra: Partial<ReceiptItem> = {}): ReceiptItem {
  const name = expandReceiptName(label);
  return {
    raw, name, qty: extra.qty ?? 1, weightLb: extra.weightLb ?? null, sizeText: extra.sizeText ?? null, priceCents, discountCents: 0,
    isFood: !NON_FOOD_LINE.test(raw.toUpperCase()),
  };
}

/** What was paid for one line after its discounts (cents). */
export const paidCents = (i: Pick<ReceiptItem, "priceCents" | "discountCents">) => Math.max(0, i.priceCents - i.discountCents);

/**
 * How well the items read add up to the receipt: "exact" within 3% of the subtotal (or of total minus tax),
 * "close" within 15%, otherwise "partial" (lines were missed or misread). "unknown" when no subtotal was found.
 */
export function readQuality(r: Pick<ParsedReceipt, "items" | "subtotalCents" | "totalCents" | "taxCents">): { quality: "exact" | "close" | "partial" | "unknown"; itemsCents: number; expectedCents: number | null } {
  const itemsCents = r.items.reduce((s, i) => s + paidCents(i), 0);
  const expectedCents = r.subtotalCents ?? (r.totalCents != null ? r.totalCents - (r.taxCents ?? 0) : null);
  if (expectedCents == null || expectedCents <= 0) return { quality: "unknown", itemsCents, expectedCents: null };
  const gap = Math.abs(itemsCents - expectedCents) / expectedCents;
  return { quality: gap <= 0.03 ? "exact" : gap <= 0.15 ? "close" : "partial", itemsCents, expectedCents };
}

/** Join a second photo of a long receipt onto the first: the overlap is dropped, totals come from whichever part has them. */
export function mergeReceipts(a: ParsedReceipt, b: ParsedReceipt): ParsedReceipt {
  // Photos of a long receipt overlap a few lines: drop b's leading lines that repeat a's trailing ones.
  const key = (i: ReceiptItem) => `${i.name}|${i.priceCents}`;
  const tail = a.items.slice(-12).map(key);
  let skip = 0;
  for (let n = Math.min(tail.length, b.items.length); n > 0; n--) {
    if (b.items.slice(0, n).map(key).join("\n") === tail.slice(-n).join("\n")) { skip = n; break; }
  }
  return {
    storeName: a.storeName ?? b.storeName,
    storeZip: a.storeZip ?? b.storeZip,
    purchasedAt: a.purchasedAt ?? b.purchasedAt,
    items: [...a.items, ...b.items.slice(skip)],
    subtotalCents: b.subtotalCents ?? a.subtotalCents,
    taxCents: b.taxCents ?? a.taxCents,
    totalCents: b.totalCents ?? a.totalCents,
    printedSavingsCents: b.printedSavingsCents ?? a.printedSavingsCents,
  };
}
