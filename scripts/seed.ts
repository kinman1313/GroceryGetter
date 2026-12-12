import "dotenv/config";
import { getDb } from "../src/db";
import { seedCatalog } from "../src/db/seed";
import { runIngestion } from "../src/lib/ingest/pipeline";
import { env } from "../src/lib/env";

/** Seeds catalog + recipes, then (local databases only) loads demo circulars for a sample ZIP so the app has data immediately. */
async function main() {
  const db = await getDb();
  const res = await seedCatalog(db, true);
  console.log(`✔ catalog: ${res.products} products, ${res.recipes} recipes`);
  // Sample circulars are for local development only; never write them into the production database.
  if (!env.demoDealsAllowed) { console.log("• skipped demo circulars: this database is remote (production). Run `npm run ingest -- <zip>` for real ads."); return; }
  const zip = process.argv[2] || process.env.SEED_ZIP || "60614";
  const run = await runIngestion({ zip, trigger: "cli", sources: ["demo"] });
  console.log(`✔ demo circulars for ${zip}: ${run.circularsSeen} circulars, ${run.dealsUpserted} deals (${run.matched} matched)`);
}
main().catch((e) => { console.error(e); process.exit(1); });
