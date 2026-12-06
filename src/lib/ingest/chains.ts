import { slugify } from "@/lib/ids";

export type ChainInfo = {
  slug: string;
  name: string;
  loyaltyProgram: string | null;
  /** Kroger-family banners can be priced/carted through the Kroger API. */
  krogerBanner?: boolean;
  /** Slug used by Instacart storefront URLs (instacart.com/store/<slug>). */
  instacartSlug?: string;
  walmart?: boolean;
  patterns: RegExp[];
};

/** Normalizes the wildly inconsistent merchant naming across circular sources and store directories. */
export const KNOWN_CHAINS: ChainInfo[] = [
  { slug: "kroger", name: "Kroger", loyaltyProgram: "Kroger Plus Card", krogerBanner: true, instacartSlug: "kroger", patterns: [/\bkroger\b/i] },
  { slug: "ralphs", name: "Ralphs", loyaltyProgram: "Ralphs Rewards", krogerBanner: true, instacartSlug: "ralphs", patterns: [/\bralphs\b/i] },
  { slug: "fred_meyer", name: "Fred Meyer", loyaltyProgram: "Fred Meyer Rewards", krogerBanner: true, instacartSlug: "fred-meyer", patterns: [/fred meyer/i] },
  { slug: "frys", name: "Fry's Food", loyaltyProgram: "Fry's VIP", krogerBanner: true, instacartSlug: "frys", patterns: [/\bfry'?s\b/i] },
  { slug: "king_soopers", name: "King Soopers", loyaltyProgram: "SooperCard", krogerBanner: true, instacartSlug: "king-soopers", patterns: [/king soopers/i] },
  { slug: "smiths", name: "Smith's", loyaltyProgram: "Smith's Rewards", krogerBanner: true, instacartSlug: "smiths", patterns: [/\bsmith'?s\b/i] },
  { slug: "harris_teeter", name: "Harris Teeter", loyaltyProgram: "VIC Card", krogerBanner: true, instacartSlug: "harris-teeter", patterns: [/harris teeter/i] },
  { slug: "marianos", name: "Mariano's", loyaltyProgram: "Mariano's Rewards", krogerBanner: true, instacartSlug: "marianos", patterns: [/mariano'?s/i] },
  { slug: "dillons", name: "Dillons", loyaltyProgram: "Plus Card", krogerBanner: true, instacartSlug: "dillons", patterns: [/\bdillons?\b/i] },
  { slug: "qfc", name: "QFC", loyaltyProgram: "QFC Advantage", krogerBanner: true, instacartSlug: "qfc", patterns: [/\bqfc\b/i] },
  { slug: "food_4_less", name: "Food 4 Less", loyaltyProgram: null, krogerBanner: true, instacartSlug: "food-4-less", patterns: [/food 4 less|food4less/i] },
  { slug: "pick_n_save", name: "Pick 'n Save", loyaltyProgram: "Fresh Perks", krogerBanner: true, instacartSlug: "pick-n-save", patterns: [/pick ?'?n'? ?save/i] },
  { slug: "walmart", name: "Walmart", loyaltyProgram: null, walmart: true, instacartSlug: "walmart", patterns: [/\bwal-?mart\b/i] },
  { slug: "target", name: "Target", loyaltyProgram: "Target Circle", instacartSlug: "target", patterns: [/\btarget\b/i] },
  { slug: "aldi", name: "ALDI", loyaltyProgram: null, instacartSlug: "aldi", patterns: [/\baldi\b/i] },
  { slug: "lidl", name: "Lidl", loyaltyProgram: "myLidl", patterns: [/\blidl\b/i] },
  { slug: "costco", name: "Costco", loyaltyProgram: "Costco Membership", instacartSlug: "costco", patterns: [/\bcostco\b/i] },
  { slug: "sams_club", name: "Sam's Club", loyaltyProgram: "Sam's Club Membership", instacartSlug: "sams-club", patterns: [/sam'?s club/i] },
  { slug: "bjs", name: "BJ's Wholesale", loyaltyProgram: "BJ's Membership", instacartSlug: "bjs", patterns: [/\bbj'?s\b/i] },
  { slug: "publix", name: "Publix", loyaltyProgram: "Club Publix", instacartSlug: "publix", patterns: [/\bpublix\b/i] },
  { slug: "heb", name: "H-E-B", loyaltyProgram: null, patterns: [/\bh-?e-?b\b/i] },
  { slug: "meijer", name: "Meijer", loyaltyProgram: "mPerks", instacartSlug: "meijer", patterns: [/\bmeijer\b/i] },
  { slug: "safeway", name: "Safeway", loyaltyProgram: "Safeway for U", instacartSlug: "safeway", patterns: [/\bsafeway\b/i] },
  { slug: "albertsons", name: "Albertsons", loyaltyProgram: "Albertsons for U", instacartSlug: "albertsons", patterns: [/\balbertsons?\b/i] },
  { slug: "vons", name: "Vons", loyaltyProgram: "Vons for U", instacartSlug: "vons", patterns: [/\bvons\b/i] },
  { slug: "jewel_osco", name: "Jewel-Osco", loyaltyProgram: "Jewel-Osco for U", instacartSlug: "jewel-osco", patterns: [/jewel/i] },
  { slug: "acme", name: "ACME Markets", loyaltyProgram: "ACME for U", instacartSlug: "acme-markets", patterns: [/\bacme\b/i] },
  { slug: "shaws", name: "Shaw's", loyaltyProgram: "Shaw's for U", instacartSlug: "shaws", patterns: [/\bshaw'?s\b/i] },
  { slug: "star_market", name: "Star Market", loyaltyProgram: "Star Market for U", patterns: [/star market/i] },
  { slug: "tom_thumb", name: "Tom Thumb", loyaltyProgram: "Tom Thumb for U", patterns: [/tom thumb/i] },
  { slug: "randalls", name: "Randalls", loyaltyProgram: "Randalls for U", patterns: [/\brandalls\b/i] },
  { slug: "stop_and_shop", name: "Stop & Shop", loyaltyProgram: "GO Rewards", instacartSlug: "stop-shop", patterns: [/stop ?(&|and) ?shop/i] },
  { slug: "giant", name: "Giant", loyaltyProgram: "Giant Flexible Rewards", instacartSlug: "giant-food", patterns: [/\bgiant\b(?! eagle)/i] },
  { slug: "giant_eagle", name: "Giant Eagle", loyaltyProgram: "myPerks", instacartSlug: "giant-eagle", patterns: [/giant eagle/i] },
  { slug: "food_lion", name: "Food Lion", loyaltyProgram: "MVP Card", instacartSlug: "food-lion", patterns: [/food lion/i] },
  { slug: "hannaford", name: "Hannaford", loyaltyProgram: null, instacartSlug: "hannaford", patterns: [/\bhannaford\b/i] },
  { slug: "wegmans", name: "Wegmans", loyaltyProgram: "Shoppers Club", instacartSlug: "wegmans", patterns: [/\bwegmans\b/i] },
  { slug: "shoprite", name: "ShopRite", loyaltyProgram: "Price Plus Club", instacartSlug: "shoprite", patterns: [/shop ?rite/i] },
  { slug: "price_chopper", name: "Price Chopper", loyaltyProgram: "AdvantEdge Card", instacartSlug: "price-chopper", patterns: [/price chopper|market 32/i] },
  { slug: "weis", name: "Weis Markets", loyaltyProgram: "Weis Rewards", instacartSlug: "weis", patterns: [/\bweis\b/i] },
  { slug: "winn_dixie", name: "Winn-Dixie", loyaltyProgram: "Winn-Dixie Rewards", instacartSlug: "winn-dixie", patterns: [/winn-? ?dixie/i] },
  { slug: "sprouts", name: "Sprouts Farmers Market", loyaltyProgram: null, instacartSlug: "sprouts", patterns: [/\bsprouts\b/i] },
  { slug: "whole_foods", name: "Whole Foods Market", loyaltyProgram: "Amazon Prime", patterns: [/whole foods/i] },
  { slug: "trader_joes", name: "Trader Joe's", loyaltyProgram: null, patterns: [/trader joe/i] },
  { slug: "winco", name: "WinCo Foods", loyaltyProgram: null, patterns: [/\bwinco\b/i] },
  { slug: "hy_vee", name: "Hy-Vee", loyaltyProgram: "Hy-Vee Fuel Saver", instacartSlug: "hy-vee", patterns: [/hy-? ?vee/i] },
  { slug: "piggly_wiggly", name: "Piggly Wiggly", loyaltyProgram: "Pig Points", patterns: [/piggly/i] },
  { slug: "ingles", name: "Ingles", loyaltyProgram: "Ingles Advantage", patterns: [/\bingles\b/i] },
  { slug: "save_a_lot", name: "Save A Lot", loyaltyProgram: null, patterns: [/save-? ?a-? ?lot/i] },
  { slug: "grocery_outlet", name: "Grocery Outlet", loyaltyProgram: null, patterns: [/grocery outlet/i] },
  { slug: "stater_bros", name: "Stater Bros.", loyaltyProgram: null, instacartSlug: "stater-bros", patterns: [/stater/i] },
  { slug: "raleys", name: "Raley's", loyaltyProgram: "Something Extra", patterns: [/raley'?s|bel air|nob hill/i] },
  { slug: "schnucks", name: "Schnucks", loyaltyProgram: "Schnucks Rewards", instacartSlug: "schnucks", patterns: [/schnucks/i] },
  { slug: "festival_foods", name: "Festival Foods", loyaltyProgram: null, patterns: [/festival foods/i] },
  { slug: "big_y", name: "Big Y", loyaltyProgram: "myBigY", patterns: [/\bbig y\b/i] },
  { slug: "market_basket", name: "Market Basket", loyaltyProgram: null, patterns: [/market basket/i] },
  { slug: "fareway", name: "Fareway", loyaltyProgram: null, patterns: [/\bfareway\b/i] },
  { slug: "brookshires", name: "Brookshire's", loyaltyProgram: "Thank You Card", patterns: [/brookshire/i] },
  { slug: "lowes_foods", name: "Lowes Foods", loyaltyProgram: "Fresh Rewards", patterns: [/lowes foods/i] },
  { slug: "food_city", name: "Food City", loyaltyProgram: "ValuCard", patterns: [/food city/i] },
  { slug: "cardenas", name: "Cardenas Markets", loyaltyProgram: null, patterns: [/cardenas/i] },
  { slug: "el_super", name: "El Super", loyaltyProgram: null, patterns: [/el super/i] },
  { slug: "fiesta_mart", name: "Fiesta Mart", loyaltyProgram: null, patterns: [/fiesta mart/i] },
  { slug: "northgate", name: "Northgate Market", loyaltyProgram: null, patterns: [/northgate/i] },
  { slug: "sedanos", name: "Sedano's", loyaltyProgram: null, patterns: [/sedano/i] },
  { slug: "dollar_general", name: "Dollar General", loyaltyProgram: "DG Rewards", patterns: [/dollar general/i] },
  { slug: "family_dollar", name: "Family Dollar", loyaltyProgram: null, patterns: [/family dollar/i] },
  { slug: "cvs", name: "CVS", loyaltyProgram: "ExtraCare", patterns: [/\bcvs\b/i] },
  { slug: "walgreens", name: "Walgreens", loyaltyProgram: "myWalgreens", patterns: [/walgreens/i] },
];

const BY_SLUG = new Map(KNOWN_CHAINS.map((c) => [c.slug, c]));

/** Resolve any merchant / store label to a chain. Unknown names get a stable slug of their own. */
export function resolveChain(label: string): ChainInfo {
  const clean = (label || "").replace(/\s+/g, " ").trim();
  for (const c of KNOWN_CHAINS) if (c.patterns.some((p) => p.test(clean))) return c;
  const slug = slugify(clean.replace(/\b(supermarket|grocery|groceries|market|foods?|store|weekly ad|circular)\b/gi, "").trim() || clean);
  return { slug, name: clean || "Local Market", loyaltyProgram: null, patterns: [] };
}

export const chainBySlug = (slug: string): ChainInfo | undefined => BY_SLUG.get(slug);

/** Merchants that appear on circular networks but never sell groceries worth planning meals around. */
const NON_GROCERY_MERCHANTS = /home depot|lowe'?s(?! foods)|best buy|staples|office depot|petsmart|petco|michaels|hobby lobby|joann|kohl'?s|macy|jcpenney|ulta|sephora|gamestop|autozone|o'?reilly|advance auto|harbor freight|tractor supply|big lots|ollie|five below|dollar tree|dick'?s sporting|academy|rei|bass pro|cabela|menards|ace hardware|true value|at&t|verizon|t-mobile|ikea|ashley|rooms to go|mattress|carmax|party city|bath & body|victoria|old navy|gap|marshalls|tj ?maxx|homegoods|ross|burlington|nordstrom|guitar center|camping world|sherwin|benjamin moore|floor ?&|lumber|boost mobile|cricket|xfinity|spectrum|dsw|famous footwear|shoe carnival|foot locker|zales|kay jewelers|pandora|lululemon|nike|adidas|express|h&m|zara|uniqlo|hallmark|yankee candle|bed bath|container store|crate|pottery barn|williams-sonoma|west elm|restoration|wayfair|overstock|lazboy|la-z-boy|havertys|bob'?s discount|value city|conn'?s|aaron'?s|rent-a-center/i;
export const isNonGroceryMerchant = (name: string) => NON_GROCERY_MERCHANTS.test(name);
