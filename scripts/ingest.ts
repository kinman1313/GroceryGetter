import "dotenv/config";
import { runIngestion, type IngestSource } from "../src/lib/ingest/pipeline";

/**
 * CLI: npm run ingest -- 60614 [--sources=flipp,demo,kroger,walmart] [--radius=5]
 */
async function main() {
  const args = process.argv.slice(2);
  const zip = args.find((a) => /^\d{5}$/.test(a));
  if (!zip) { console.error("usage: npm run ingest -- <zip> [--sources=flipp,demo,kroger,walmart] [--radius=5]"); process.exit(2); }
  const sourcesArg = args.find((a) => a.startsWith("--sources="))?.split("=")[1];
  const radius = Number(args.find((a) => a.startsWith("--radius="))?.split("=")[1] || 5);
  const sources = sourcesArg ? (sourcesArg.split(",") as IngestSource[]) : undefined;
  const run = await runIngestion({ zip, trigger: "cli", sources, radiusMiles: radius, onLog: (m) => console.log("  ·", m) });
  console.log(JSON.stringify({ status: run.status, circulars: run.circularsSeen, items: run.itemsSeen, deals: run.dealsUpserted, matched: run.matched, error: run.error }, null, 2));
  process.exit(run.status === "failed" ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
