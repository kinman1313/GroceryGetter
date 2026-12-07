import { KNOWN_CHAINS, chainBySlug } from "@/lib/ingest/chains";

/**
 * Store pages where shoppers clip digital coupons onto their card. Checked by hand: the Albertsons
 * family, Hy-Vee, Winn-Dixie and Target load; Kroger-family sites block automated checks, so their
 * long-standing /savings/cl/coupons/ path is used. Chains without an entry get no link.
 */
const KROGER_DOMAINS: Record<string, string> = {
  kroger: "www.kroger.com", ralphs: "www.ralphs.com", fred_meyer: "www.fredmeyer.com", frys: "www.frysfood.com", king_soopers: "www.kingsoopers.com",
  smiths: "www.smithsfoodanddrug.com", marianos: "www.marianos.com", dillons: "www.dillons.com", qfc: "www.qfc.com", pick_n_save: "www.picknsave.com",
};
const ALBERTSONS_DOMAINS: Record<string, string> = {
  safeway: "www.safeway.com", albertsons: "www.albertsons.com", vons: "www.vons.com", jewel_osco: "www.jewelosco.com", acme: "www.acmemarkets.com",
  shaws: "www.shaws.com", star_market: "www.starmarket.com", tom_thumb: "www.tomthumb.com", randalls: "www.randalls.com",
};
const OTHER_COUPON_PAGES: Record<string, string> = {
  target: "https://www.target.com/circle",
  hy_vee: "https://www.hy-vee.com/deals/coupons",
  winn_dixie: "https://www.winndixie.com/coupons",
  publix: "https://www.publix.com/savings/digital-coupons",
};

export function couponPageFor(chainSlug: string): string | null {
  if (KROGER_DOMAINS[chainSlug]) return `https://${KROGER_DOMAINS[chainSlug]}/savings/cl/coupons/`;
  if (ALBERTSONS_DOMAINS[chainSlug]) return `https://${ALBERTSONS_DOMAINS[chainSlug]}/loyalty/coupons-deals`;
  return OTHER_COUPON_PAGES[chainSlug] ?? null;
}

/** Chains that have a card or membership worth saving, for the "add a card" picker. */
export const LOYALTY_CHAINS = KNOWN_CHAINS.filter((c) => c.loyaltyProgram).map((c) => ({ slug: c.slug, name: c.name, program: c.loyaltyProgram as string }))
  .sort((a, b) => a.name.localeCompare(b.name));

export function programFor(chainSlug: string): string {
  return chainBySlug(chainSlug)?.loyaltyProgram ?? "loyalty card";
}

/**
 * Normalise what someone types or reads off a card: spaces, dashes and dots go; letters and digits stay.
 * Phone numbers work too, since most stores look the account up by phone at the register.
 */
export function normalizeCardNumber(raw: string): string | null {
  const v = raw.replace(/[\s\-.()]/g, "").replace(/^\+1(?=\d{10}$)/, "");
  if (!/^[A-Za-z0-9]{4,40}$/.test(v)) return null;
  return v.toUpperCase();
}

export const isPhoneNumber = (v: string) => /^\d{10}$/.test(v);
