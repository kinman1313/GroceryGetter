import "dotenv/config";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { enrichFlippSizes, fetchFlippCirculars, fetchFlippFlyers } from "../src/lib/ingest/flipp";
import { fetchKroger } from "../src/lib/ingest/kroger";
import type { ShelfPrice } from "../src/lib/prices/shelf";
import { coverageReport, formatCoverage } from "../src/lib/ingest/coverage";
import type { RawCircular } from "../src/lib/ingest/types";
import { env } from "../src/lib/env";

/**
 * Measure deal coverage for one or more ZIPs: stores reached, share of food deals matched to the catalog, and
 * share with a regular price we can stand behind.
 *
 *   npm run coverage -- 75013 60614                 # live pull, snapshot saved to .coverage/<zip>.json
 *   npm run coverage -- 75013 --snapshot             # re-score the saved snapshot (no network)
 *
 * Re-scoring a snapshot measures normalizer changes against the exact same ads.
 */
async function main() {
  const args = process.argv.slice(2);
  const zips = args.filter((a) => /^\d{5}$/.test(a));
  const fromSnapshot = args.includes("--snapshot");
  const json = args.includes("--json");
  if (!zips.length) { console.error("usage: npm run coverage -- <zip> [<zip>...] [--snapshot] [--json]"); process.exit(2); }
  const dir = join(process.cwd(), ".coverage");
  mkdirSync(dir, { recursive: true });
  const reports = [];
  for (const zip of zips) {
    const file = join(dir, `${zip}.json`);
    let circulars: RawCircular[];
    let groceryMerchantsOnFlipp: string[] = [];
    let shelf: ShelfPrice[] = [];
    if (fromSnapshot) {
      if (!existsSync(file)) { console.error(`no snapshot for ${zip}; run without --snapshot first`); process.exit(2); }
      const snap = JSON.parse(readFileSync(file, "utf8")) as { circulars: RawCircular[]; groceryMerchantsOnFlipp: string[]; shelf?: ShelfPrice[] };
      circulars = snap.circulars;
      shelf = snap.shelf ?? [];
      groceryMerchantsOnFlipp = snap.groceryMerchantsOnFlipp ?? [];
    } else {
      const log = (m: string) => { if (!json) console.log("  ·", m); };
      circulars = await fetchFlippCirculars(zip, { log });
      // Fine print looked up on an earlier run is reused, like ingestion reuses it from the deals table.
      const known = new Map<string, string>();
      if (existsSync(file)) {
        const prev = JSON.parse(readFileSync(file, "utf8")) as { circulars: RawCircular[] };
        for (const c of prev.circulars) for (const it of c.items) if (it.sizeText != null) known.set(it.externalId, it.sizeText);
      }
      const t0 = Date.now();
      const sizes = await enrichFlippSizes(circulars, known, { log, max: 5000, budgetMs: 240000 });
      log(`size lookups: ${sizes.looked} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      if (env.kroger.enabled) {
        const pull = await fetchKroger(zip, 5, log);
        circulars.push(...pull.circulars);
        shelf = pull.shelf;
      }
      const flyers = await fetchFlippFlyers(zip);
      groceryMerchantsOnFlipp = [...new Set(flyers.filter((f) => (f.categories || []).some((c) => /grocer|food/i.test(c))).map((f) => f.merchant.trim()))].sort();
      writeFileSync(file, JSON.stringify({ zip, fetchedAt: new Date().toISOString(), groceryMerchantsOnFlipp, circulars, shelf }));
    }
    const r = coverageReport(zip, circulars, shelf);
    reports.push({ ...r, groceryMerchantsOnFlipp });
    if (!json) console.log(formatCoverage(r));
  }
  if (json) console.log(JSON.stringify(reports, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
