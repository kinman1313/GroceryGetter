import { CATALOG } from "@/data/catalog";
import { currentCircularWeek, type RawCircular, type RawCircularItem } from "./types";

/**
 * Deterministic sample circulars. Used when live sources are disabled or return nothing for a
 * ZIP (rural areas, outages, offline dev). Prices derive from catalog baselines with realistic
 * discount structures, seeded by ZIP + week so a user sees a stable "this week's ad".
 */
export const DEMO_CHAINS = [
  { slug: "fresh_fields", name: "Fresh Fields Market", loyalty: "Fresh Rewards", style: "premium", offset: [0.012, 0.018] },
  { slug: "valuemart", name: "ValueMart", loyalty: null, style: "discount", offset: [-0.02, 0.01] },
  { slug: "hometown_grocers", name: "Hometown Grocers", loyalty: "Hometown Card", style: "classic", offset: [0.008, -0.025] },
  { slug: "costless_club", name: "Costless Club", loyalty: "Club Membership", style: "warehouse", offset: [-0.03, -0.02] },
  { slug: "mercado_sol", name: "Mercado Sol", loyalty: null, style: "latin", offset: [0.025, -0.005] },
] as const;

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

const BRANDS: Record<string, string[]> = {
  "Meat & Seafood": ["Fresh", "USDA Choice", "All Natural", "Family Pack", "Farm Raised"],
  "Dairy & Eggs": ["Store Brand", "Organic Valley", "Land O Lakes", "Chobani", "Kraft", "Tillamook"],
  Produce: ["Fresh", "Organic", "Locally Grown", "Jumbo", "Sweet"],
  Pantry: ["Store Brand", "Barilla", "Goya", "Bush's", "Hunt's", "Quaker", "Kellogg's", "Jif", "Heinz"],
  Frozen: ["Store Brand", "Birds Eye", "Tyson", "DiGiorno", "Ore-Ida"],
  Bakery: ["Store Brand", "Nature's Own", "Sara Lee", "Mission"],
  Snacks: ["Lay's", "Nabisco", "Nature Valley", "Store Brand"],
  Beverages: ["Tropicana", "Folgers", "Lipton", "Store Brand"],
  Deli: ["Boar's Head", "Deli Fresh", "Store Brand"],
};

const sizeText = (item: (typeof CATALOG)[number]) => {
  const q = item.typicalPackageQty;
  if (item.baseUnit === "oz") return q >= 16 && q % 16 === 0 ? `${q / 16} lb` : `${q} oz`;
  if (item.baseUnit === "floz") return q >= 128 ? `${q / 128} gal` : q === 64 ? "64 fl oz" : `${q} fl oz`;
  return `${q} ct`;
};

export function buildDemoCirculars(zip: string, now = new Date()): RawCircular[] {
  const week = currentCircularWeek(now);
  const out: RawCircular[] = [];
  for (const chain of DEMO_CHAINS) {
    const rand = mulberry32(hash(`${zip}:${week.weekKey}:${chain.slug}`));
    const picks = [...CATALOG].sort(() => rand() - 0.5);
    const count = chain.style === "warehouse" ? 38 : chain.style === "discount" ? 60 : 52;
    const items: RawCircularItem[] = [];
    let idx = 0;
    for (const item of picks) {
      if (items.length >= count) break;
      if (chain.style === "warehouse" && (item.category === "Produce" || item.category === "Bakery") && rand() < 0.6) continue;
      if (chain.style === "latin" && item.category === "Frozen" && rand() < 0.6) continue;
      idx++;
      const brand = BRANDS[item.category]?.[Math.floor(rand() * (BRANDS[item.category]?.length ?? 1))] ?? "";
      const byWeight = item.baseUnit === "oz" && (item.tags.includes("by_weight") || item.category === "Meat & Seafood" || item.category === "Deli");
      const pkgQty = chain.style === "warehouse" && !byWeight ? item.typicalPackageQty * 2 : item.typicalPackageQty;
      const baselinePkg = item.baselinePricePerUnit * (byWeight ? 16 : pkgQty);
      // discount depth distribution: most 15–35 %, some loss-leaders 40–55 %
      const r = rand();
      const discount = r < 0.12 ? 0.4 + rand() * 0.15 : r < 0.8 ? 0.15 + rand() * 0.2 : 0.05 + rand() * 0.1;
      const premium = chain.style === "premium" ? 1.12 : chain.style === "discount" || chain.style === "warehouse" ? 0.92 : 1;
      const salePrice = Math.max(0.25, baselinePkg * premium * (1 - discount));
      const name = `${brand ? brand + " " : ""}${item.name.split("(")[0].trim()}${byWeight ? "" : `, ${chain.style === "warehouse" && !byWeight ? sizeText({ ...item, typicalPackageQty: pkgQty }) : sizeText(item)}`}`;
      const structure = rand();
      let raw: RawCircularItem;
      const base = { externalId: `${chain.slug}:${week.weekKey}:${idx}`, name, flippCategory: "Food Items" as const, imageUrl: null };
      if (byWeight) {
        raw = { ...base, currentPrice: round2(salePrice), postPriceText: "/lb", prePriceText: null, saleStory: discount > 0.35 ? "Hot Deal" : null, originalPrice: round2(baselinePkg * premium) };
      } else if (structure < 0.18 && salePrice < 6) {
        raw = { ...base, currentPrice: null, prePriceText: "Buy One Get One", postPriceText: "FREE", saleStory: "BOGO", originalPrice: round2(baselinePkg * premium) };
      } else if (structure < 0.4 && salePrice < 5) {
        const n = salePrice < 2 ? 3 : 2;
        raw = { ...base, currentPrice: round2(salePrice * n * 1.02), prePriceText: `${n} for`, postPriceText: null, saleStory: null, originalPrice: round2(baselinePkg * premium) };
      } else if (structure < 0.55 && chain.loyalty) {
        raw = { ...base, currentPrice: round2(salePrice), postPriceText: `with ${chain.loyalty}`, prePriceText: null, saleStory: `Save ${Math.round(discount * 100)}%`, originalPrice: round2(baselinePkg * premium) };
      } else if (structure < 0.65) {
        raw = { ...base, currentPrice: round2(salePrice), postPriceText: "ea. Limit 4", prePriceText: null, saleStory: "Digital Coupon", originalPrice: round2(baselinePkg * premium) };
      } else {
        raw = { ...base, currentPrice: round2(salePrice), postPriceText: "ea", prePriceText: null, saleStory: discount > 0.3 ? "Weekly Special" : null, originalPrice: round2(baselinePkg * premium) };
      }
      items.push(raw);
    }
    out.push({
      source: "demo",
      externalId: `${chain.slug}:${week.weekKey}:${zip}`,
      chainLabel: chain.name,
      title: `${chain.name} Weekly Ad`,
      validFrom: week.start,
      validTo: week.end,
      items,
    });
  }
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
