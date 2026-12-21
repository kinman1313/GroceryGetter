import "dotenv/config";

/**
 * CLI for government price benchmarks.
 *
 *   npm run benchmarks                                # pull every source that has a key (ignores the schedule)
 *   npm run benchmarks -- --source=bls                # one source
 *   npm run benchmarks -- --source=usda --dry-run     # fetch and parse, store nothing
 *   npm run benchmarks -- --source=usda --inspect     # print the raw shape of one USDA report row (field names)
 *   npm run benchmarks -- --typical=TX                # show the typical prices a Texas shopper would get
 */
async function main() {
  const args = process.argv.slice(2);
  const arg = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
  const sources = (arg("source")?.split(",") ?? ["bls", "usda"]).filter((s): s is "bls" | "usda" => s === "bls" || s === "usda");
  const { env } = await import("../src/lib/env");

  if (args.includes("--inspect")) {
    const key = env.benchmarks.usdaApiKey;
    if (!key) { console.error("Set USDA_MARS_API_KEY first."); process.exit(2); }
    const { fetchUsdaReport, collectRows, parseUsdaReport } = await import("../src/lib/benchmarks/usda");
    for (const slug of env.benchmarks.usdaReports) {
      const json = await fetchUsdaReport(slug, key);
      const rows = collectRows(json);
      const parsed = parseUsdaReport(json, slug);
      console.log(`\nUSDA report ${slug}: ${rows.length} rows; ${parsed.rows.length} benchmarks; skipped ${JSON.stringify(parsed.skipped)}`);
      console.log("Top-level keys:", Array.isArray(json) ? `array of ${json.length}` : Object.keys(json as object));
      console.log("First row:", JSON.stringify(rows[0] ?? null, null, 2));
    }
    process.exit(0);
  }

  const state = arg("typical");
  if (state) {
    const { typicalBenchmarks } = await import("../src/lib/benchmarks/store");
    const m = await typicalBenchmarks(state);
    console.table([...m.entries()].map(([id, b]) => ({ product: id, perUnit: (b.micros / 1e6).toFixed(4), area: b.region, period: b.period })));
    process.exit(0);
  }

  const { refreshBenchmarks } = await import("../src/lib/benchmarks/store");
  const results = await refreshBenchmarks({ sources, force: true, dryRun: args.includes("--dry-run") });
  for (const r of results) {
    console.log(`${r.source}: ${r.status}, ${r.rows} rows`);
    for (const line of r.log) console.log("  ·", line);
  }
  process.exit(results.some((r) => r.status === "failed") ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
