import type { RawDealInput } from "@/lib/normalize";

export type RawCircular = {
  source: "flipp" | "demo" | "kroger" | "pdf" | "walmart";
  externalId: string;
  chainLabel: string;
  title: string;
  validFrom: number;
  validTo: number;
  logoUrl?: string | null;
  flippMerchantId?: number | null;
  krogerLocationId?: string | null;
  items: RawCircularItem[];
};

export type RawCircularItem = RawDealInput & {
  externalId: string;
  /** Size-bearing fine print (Flipp item description); "" when looked up and none found. */
  sizeText?: string | null;
  imageUrl?: string | null;
  validFrom?: number | null;
  validTo?: number | null;
  /** The store's ordinary current price, not a sale (see deals.everyday). */
  everyday?: boolean;
};

export type Logger = (message: string) => void;

/** Most US grocery circulars run Wednesday → Tuesday. */
export function currentCircularWeek(now = new Date()): { start: number; end: number; weekKey: string } {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = d.getUTCDay(); // 0 Sun .. 3 Wed
  const back = (day - 3 + 7) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  const start = d.getTime();
  const end = start + 7 * 86400000 - 1;
  return { start, end, weekKey: d.toISOString().slice(0, 10) };
}
