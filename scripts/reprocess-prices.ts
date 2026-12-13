import "dotenv/config";
import { reprocessObservations } from "../src/lib/prices/reprocess";

/**
 * Re-derive the matched product and package size of stored prices with today's normalizer.
 * Dry run by default: prints what would change. Pass --apply to write it. Rows are never deleted;
 * only derived fields (product, package size, unit prices) change. Run against production only with the owner's go-ahead.
 */
async function main() {
  const apply = process.argv.includes("--apply");
  const where = process.env.DATABASE_URL ?? "(default local database)";
  console.log(`${apply ? "APPLYING" : "Dry run"} against ${where.replace(/\/\/.*@/, "//***@")}`);
  const s = await reprocessObservations({ apply });
  console.log(`scanned ${s.scanned}, ${apply ? "updated" : "would update"} ${s.changed}`);
  for (const [k, n] of Object.entries(s.byReason).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(6)}  ${k}`);
  for (const x of s.samples) console.log(`  e.g. ${x.rawName} :: ${x.reasons.join("; ")}`);
  if (!apply && s.changed) console.log("\nRe-run with --apply to write these changes.");
}
main().catch((e) => { console.error(e); process.exit(1); });
