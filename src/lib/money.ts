export const fmtCents = (c: number | null | undefined, opts: { sign?: boolean } = {}) => {
  if (c == null || Number.isNaN(c)) return "—";
  const v = Math.abs(c) / 100;
  const s = `$${v.toFixed(2)}`;
  if (opts.sign && c < 0) return `-${s}`;
  return s;
};
export const fmtPct = (p: number | null | undefined, digits = 0) => (p == null ? "—" : `${(p * 100).toFixed(digits)}%`);
export const micros = (dollars: number) => Math.round(dollars * 1_000_000);
export const fromMicros = (m: number) => m / 1_000_000;
/** $/base-unit micros -> human string, e.g. "$0.19/oz" */
export const fmtUnitPrice = (m: number | null | undefined, unit: string | null | undefined) => {
  if (m == null || !unit) return "";
  const d = m / 1_000_000;
  if (unit === "oz") return d * 16 >= 1 ? `$${(d * 16).toFixed(2)}/lb` : `${(d * 100).toFixed(1)}¢/oz`;
  if (unit === "floz") return d * 128 >= 2 ? `$${(d * 128).toFixed(2)}/gal` : `${(d * 100).toFixed(1)}¢/fl oz`;
  return `$${d.toFixed(2)}/ea`;
};
