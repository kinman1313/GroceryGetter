import "dotenv/config";
import { getDb } from "../src/db";

async function main() {
  process.env.SKIP_AUTO_MIGRATE = "0";
  await getDb();
  console.log("✔ migrations applied and base catalog seeded");
}
main().catch((e) => { console.error(e); process.exit(1); });
