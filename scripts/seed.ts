import "dotenv/config";
import { getDb } from "../src/db";
import { seedCatalog } from "../src/db/seed";
import { runIngestion } from "../src/lib/ingest/pipeline";

/** Seeds catalog + recipes, then loads demo circulars for a sample ZIP so the app has data immediately. */
async function main() {
  const db = await getDb();
  const res = await seedCatalog(db, true);
  console.log(`✔ catalog: ${res.products} products, ${res.recipes} recipes`);
  const zip = process.argv[2] || process.env.SEED_ZIP || "60614";
  const run = await runIngestion({ zip, trigger: "cli", sources: ["demo"] });
  console.log(`✔ demo circulars for ${zip}: ${run.circularsSeen} circulars, ${run.dealsUpserted} deals (${run.matched} matched)`);
}
main().catch((e) => { console.error(e); process.exit(1); });
