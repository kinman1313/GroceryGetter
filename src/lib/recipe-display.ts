import { fmtQty } from "@/lib/normalize/units";

/** Kitchen-facing quantity. Spices are stored as a fraction of a jar, which otherwise prints as "0.05 ct". */
export function fmtRecipeQty(
  qty: number,
  unit: string | null | undefined,
  productId?: string | null,
): string {
  if (productId === "spices") {
    if (qty < 0.1) return "a pinch";
    if (qty < 0.35) return "a dash";
  }
  return fmtQty(qty, unit);
}

export function recipeTimeLabel(opts: {
  prepMinutes: number;
  cookMinutes: number;
  restLabel?: string | null;
}): string {
  const active = opts.prepMinutes + opts.cookMinutes;
  return opts.restLabel ? `${active} min + ${opts.restLabel}` : `${active} min`;
}

export function recipeTotalIso(opts: {
  prepMinutes: number;
  cookMinutes: number;
  restMinutes?: number | null;
}): string {
  const total = opts.prepMinutes + opts.cookMinutes + (opts.restMinutes ?? 0);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours && minutes) return `PT${hours}H${minutes}M`;
  if (hours) return `PT${hours}H`;
  return `PT${minutes}M`;
}
