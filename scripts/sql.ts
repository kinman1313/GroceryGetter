import "dotenv/config";
import { createClient } from "@libsql/client";

/** Quick read-only SQL console: npm run db:sql -- "select count(*) from deals" */
async function main() {
  const q = process.argv.slice(2).join(" ").trim();
  if (!q) { console.error('usage: npm run db:sql -- "select ..."'); process.exit(2); }
  const c = createClient({ url: process.env.DATABASE_URL || "file:./data/grocerygetter.db", authToken: process.env.TURSO_AUTH_TOKEN });
  const r = await c.execute(q);
  console.table(r.rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => Number.isNaN(Number(k))))));
}
main().catch((e) => { console.error(e.message); process.exit(1); });
