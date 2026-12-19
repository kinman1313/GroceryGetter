/** One benchmark price ready to store (see the benchmark_prices table). */
export type BenchmarkRow = {
  source: "bls" | "usda";
  kind: "average" | "advertised";
  seriesId: string;
  canonicalId: string;
  region: string;
  period: string;
  pricePerUnitMicros: number;
  rawPrice: number;
  rawUnit: string;
  rawItem: string;
  sampleSize: number | null;
  fetchedAt: number;
};

/** What the app needs to show or use a benchmark: the price per catalog base unit, where it came from and when. */
export type Benchmark = { micros: number; source: "BLS" | "USDA"; region: string; period: string };
