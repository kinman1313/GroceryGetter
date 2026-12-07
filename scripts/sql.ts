import "dotenv/config";
import { createClient } from "@libsql/client";
import { resolveDbConfig } from "../src/lib/db-config";

/** Quick read-only SQL console: npm run db:sql -- "select count(*) from deals" */
async function main() {
  const q = process.argv.slice(2).join(" ").trim();
  if (!q) { console.error('usage: npm run db:sql -- "select ..."'); process.exit(2); }
  const c = createClient(resolveDbConfig());
  const r = await c.execute(q);
  console.table(r.rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => Number.isNaN(Number(k))))));
}
main().catch((e) => { console.error(e.message); process.exit(1); });
