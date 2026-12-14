import "dotenv/config";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "../src/db/schema";
import { resolveDbConfig } from "../src/lib/db-config";
import { reprocessObservations } from "../src/lib/prices/reprocess";

/**
 * Re-derive the matched product and package size of stored prices with today's normalizer.
 * Dry run by default: prints what would change and writes nothing (it does not even run migrations or seeding).
 * Pass --apply to write. Rows are never deleted; only derived fields (product, package size, unit prices) change.
 * Uses the same connection settings as the app (DATABASE_URL / TURSO_DATABASE_URL + TURSO_AUTH_TOKEN).
 */
async function main() {
  const apply = process.argv.includes("--apply");
  const cfg = resolveDbConfig();
  console.log(`${apply ? "APPLYING" : "Dry run"} against ${cfg.url.replace(/\?.*$/, "")} (from ${cfg.source || "default"})`);
  const db = drizzle({ client: createClient({ url: cfg.url, authToken: cfg.authToken }), schema });
  const s = await reprocessObservations({ apply, db, onProgress: (n, c) => console.log(`  ...scanned ${n}, ${apply ? "updated" : "would update"} ${c}`) });
  console.log(`scanned ${s.scanned}, ${apply ? "updated" : "would update"} ${s.changed}`);
  for (const [k, n] of Object.entries(s.byReason).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(6)}  ${k}`);
  for (const x of s.samples) console.log(`  e.g. ${x.rawName} :: ${x.reasons.join("; ")}`);
  if (!apply && s.changed) console.log("\nRe-run with --apply to write these changes.");
}
main().catch((e) => { console.error(e); process.exit(1); });
