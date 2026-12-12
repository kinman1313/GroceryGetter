import type { DealType, DealConditions } from "@/db/schema";

export type RawPriceInput = {
  currentPrice: number | null | undefined;
  originalPrice?: number | null;
  prePriceText?: string | null;
  postPriceText?: string | null;
  saleStory?: string | null;
  name?: string | null;
  disclaimer?: string | null;
};

export type ParsedPrice = {
  /** Effective price per single package/unit in cents (after BOGO / multi math). null if unknown */
  effectiveCents: number | null;
  /** Price as printed (per package) in cents, before promo math */
  printedCents: number | null;
  originalCents: number | null;
  dealType: DealType;
  qtyRequired: number;
  perPound: boolean;
  percentOff: number | null;
  conditions: DealConditions;
  notes: string[];
  skip: boolean; // e.g. wholesale case pricing or non-price text like "starting at"
  confidence: number;
};

const money = (s: string | null | undefined): number | null => {
  if (!s) return null;
  const m = s.replace(/,/g, "").match(/\$\s*(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*¢|\b(\d+\.\d{2})\b/);
  if (!m) return null;
  if (m[1]) return Math.round(parseFloat(m[1]) * 100);
  if (m[2]) return Math.round(parseFloat(m[2]));
  if (m[3]) return Math.round(parseFloat(m[3]) * 100);
  return null;
};

export function parsePrice(input: RawPriceInput): ParsedPrice {
  const pre = (input.prePriceText || "").trim();
  const post = (input.postPriceText || "").trim();
  const story = (input.saleStory || "").trim();
  const name = input.name || "";
  const disc = input.disclaimer || "";
  const all = `${pre} | ${post} | ${story} | ${disc}`.toLowerCase();
  const notes: string[] = [];
  const conditions: DealConditions = {
    loyaltyRequired: /with (?:your )?(?:club |rewards |loyalty |bonus|plus|advantage|preferred|shoppers?|fresh pass|vic |mvp |mperks|digital )?card|w\/ ?card|member price|members? only|w\/ membership|with membership|clubcard|plus card|rewards|for u|just for u|fresh values|mvp|preferred|extracare/.test(all),
    digitalCouponRequired: /digital coupon|digital deal|ecoupon|e-coupon|app coupon|coupon|clip|load to card|with coupon/.test(all),
    limit: null,
    minQty: null,
    memberOnly: /member price|members? only|membership|member's mark|with membership/.test(all),
    notes,
  };
  const lim = all.match(/limit\s*(\d+)/);
  if (lim) conditions.limit = parseInt(lim[1], 10);
  const mustBuy = all.match(/(?:must buy|when you buy|buy)\s*(\d+)\s*(?:or more)?(?!\s*get)/);
  if (mustBuy && /must buy|when you buy|or more|participating/.test(all)) conditions.minQty = parseInt(mustBuy[1], 10);

  let printed = input.currentPrice != null && input.currentPrice > 0 ? Math.round(input.currentPrice * 100) : null;
  const original = input.originalPrice != null && input.originalPrice > 0 ? Math.round(input.originalPrice * 100) : null;
  if (printed == null) printed = money(pre) ?? money(post) ?? money(story);

  let dealType: DealType = "regular";
  let qtyRequired = 1;
  let effective: number | null = printed;
  let percentOff: number | null = null;
  let confidence = printed != null ? 0.95 : 0.4;
  let skip = false;

  // Wholesale / case pricing (Restaurant Depot etc.)
  if (/\b(cs|case)\b/.test(post.toLowerCase()) || /\/cs\b|per case/.test(all)) {
    skip = true;
    notes.push("case pricing");
  }
  if (/starting at|as low as|from \$/.test(all)) {
    notes.push("starting-at price");
    confidence *= 0.6;
  }

  // Multi-buy: "2/" "2 for" "3/$5" "10 for 10"
  const multi = `${pre} ${story}`.match(/(\d+)\s*(?:\/|for)\s*(?:\$?\s*(\d+(?:\.\d{1,2})?))?/i);
  if (multi && !/get\s*\d/i.test(pre)) {
    const n = parseInt(multi[1], 10);
    if (n >= 2 && n <= 20) {
      const total = multi[2] ? Math.round(parseFloat(multi[2]) * 100) : printed;
      if (total != null) {
        dealType = "multi";
        printed = total;
        effective = Math.round(total / n);
        if (conditions.minQty && conditions.minQty >= n) qtyRequired = conditions.minQty;
        else if (/must buy|when you buy/.test(all)) qtyRequired = n;
        notes.push(`${n} for ${(total / 100).toFixed(2)}`);
      }
    }
  }

  // BOGO family
  const bogoPct = all.match(/(?:bogo|buy\s*(?:1|one)\s*,?\s*get\s*(?:1|one))\s*(\d{1,2})\s*%\s*off/);
  const bxgy = all.match(/buy\s*(\d|one|two|three)\s*,?\s*get\s*(\d|one|two|three)\s*(?:free|of equal)/);
  const wordNum = (w: string) => ({ one: 1, two: 2, three: 3 })[w] ?? parseInt(w, 10);
  if (bogoPct && printed != null) {
    const pct = parseInt(bogoPct[1], 10) / 100;
    dealType = "bogo";
    qtyRequired = 2;
    effective = Math.round((printed * (2 - pct)) / 2);
    notes.push(`BOGO ${Math.round(pct * 100)}% off`);
  } else if (/\bbogo\b|buy\s*(?:1|one)\s*,?\s*get\s*(?:1|one)\s*(?:free|of equal)|b1g1|buy one get one/.test(all) && printed != null) {
    dealType = "bogo";
    qtyRequired = 2;
    effective = Math.round(printed / 2);
    notes.push("Buy one get one free");
  } else if (bxgy && printed != null) {
    const x = wordNum(bxgy[1]);
    const y = wordNum(bxgy[2]);
    if (x >= 1 && y >= 1 && x + y <= 10) {
      dealType = "buy_x_get_y";
      qtyRequired = x + y;
      effective = Math.round((printed * x) / (x + y));
      notes.push(`Buy ${x} get ${y} free`);
    }
  } else if (/\bbogo\b|buy one get one/.test(all) && printed == null) {
    dealType = "bogo";
    qtyRequired = 2;
    notes.push("BOGO (price not printed)");
  }

  // Percent off (no explicit price)
  const pctOff = all.match(/(\d{1,2})\s*%\s*off/);
  if (pctOff && dealType === "regular") {
    percentOff = parseInt(pctOff[1], 10) / 100;
    if (printed == null) {
      dealType = "percent_off";
      confidence = 0.5;
      notes.push(`${Math.round(percentOff * 100)}% off`);
    }
  }

  // "Save $X" with original price known
  if (dealType === "regular" && printed != null && original != null && original > printed) notes.push(`save ${((original - printed) / 100).toFixed(2)}`);
  if (dealType === "regular" && /\bsave\b/.test(all) && printed != null && !original) {
    const sv = money(story) ?? money(pre);
    if (sv && sv < printed) notes.push(`save ${(sv / 100).toFixed(2)}`);
  }

  // Per-pound
  const perPound = /(^|[\s/])lbs?\.?(\s|$|\.)|per lb|per pound|\/lb/.test(post.toLowerCase()) || /\/lb\b|per lb/.test(story.toLowerCase()) || /\bper lb\b/.test(name.toLowerCase());
  if (perPound) dealType = dealType === "regular" ? "per_lb" : dealType;

  if (conditions.loyaltyRequired) notes.push("loyalty card");
  if (conditions.digitalCouponRequired) notes.push("digital coupon");
  if (conditions.limit) notes.push(`limit ${conditions.limit}`);
  if (conditions.minQty && conditions.minQty > 1 && qtyRequired < conditions.minQty) qtyRequired = conditions.minQty;

  // Most ads print no "was" price, but many state the regular price in words. Recover it only from wording that
  // pins it to this item at this price; anything hedged ("save up to", "with coupon", "when you buy 4") is left alone.
  let originalCents = original;
  // Only when the ad's price field carries the price: a price fished out of "save up to $4.02" is an upper bound.
  if (originalCents == null && printed != null && printed > 0 && input.currentPrice != null && input.currentPrice > 0) {
    const derived = regularFromAdText({ pre, post, story, disc, printed, dealType });
    if (derived != null) {
      originalCents = derived.cents;
      notes.push(`regular ${(derived.cents / 100).toFixed(2)} (${derived.basis})`);
    }
  }

  if (effective != null && (effective <= 0 || effective > 50000)) {
    effective = null;
    confidence = 0.2;
  }

  return { effectiveCents: effective, printedCents: printed, originalCents, dealType, qtyRequired, perPound, percentOff, conditions, notes, skip, confidence };
}

const HEDGED = /\bup to\b|as low as|starting at|coupon|when you (?:buy|spend|purchase)|must buy|\bspend\b|on (?:your )?(?:next )?purchase|\bany \d|\bon \d|\bmix\b|\bor more\b|per transaction|in a single|participating|rebate|gift card|points/;

/**
 * The regular price of one package stated in an ad's own words, given the printed price of one package:
 * - "Reg. $4.99" / "Regular price $4.99" / "Was $4.99"
 * - Buy-one-get-one and buy-X-get-Y deals: the printed price is what one costs normally
 * - "-25%" or "25% off" next to a printed sale price: regular = price / (1 − 25%)
 * - "Save $1.50" next to a printed sale price: regular = price + $1.50
 * Returns null when the wording is hedged or the deal is a multi-buy (where the saving is spread over several items).
 */
export function regularFromAdText(a: { pre: string; post: string; story: string; disc: string; printed: number; dealType: DealType }): { cents: number; basis: string } | null {
  const pre = a.pre.toLowerCase(), post = a.post.toLowerCase(), story = a.story.toLowerCase(), disc = a.disc.toLowerCase();
  const all = `${pre} | ${post} | ${story} | ${disc}`;
  const ok = (cents: number | null, basis: string) => (cents != null && cents > a.printed && cents <= a.printed * 10 ? { cents, basis } : null);

  const reg = all.match(/\b(?:reg\.?|regular(?: price)?|was|orig\.?|originally)\s*:?\s*\$\s*(\d+(?:\.\d{1,2})?)/);
  if (reg && !/\bup to\b|when you (?:buy|spend)/.test(all)) return ok(Math.round(parseFloat(reg[1]) * 100), "ad says regular price");

  // The printed price is what one package costs; the free (or discounted) one is the deal.
  if (a.dealType === "bogo" || a.dealType === "buy_x_get_y") return a.printed > 0 ? { cents: a.printed, basis: "buy-one-get-one shelf price" } : null;
  if (a.dealType !== "regular" && a.dealType !== "per_lb") return null;

  const promo = `${pre} | ${story}`;
  if (HEDGED.test(promo) || HEDGED.test(post)) return null;
  const pct = promo.match(/(?:^|[\s|(])-\s*(\d{1,2})\s*%|(\d{1,2})\s*%\s*off\b/);
  if (pct && !/of equal|lesser|bogo|buy/.test(promo)) {
    const p = parseInt(pct[1] ?? pct[2], 10) / 100;
    if (p >= 0.05 && p <= 0.75) return ok(Math.round(a.printed / (1 - p)), "ad's percent off");
  }
  const save = promo.match(/\bsave\s*\$\s*(\d+(?:\.\d{1,2})?)/);
  if (save) return ok(a.printed + Math.round(parseFloat(save[1]) * 100), "ad's dollar savings");
  return null;
}
