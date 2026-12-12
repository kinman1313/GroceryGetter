import "dotenv/config";
import { createClient, type InStatement } from "@libsql/client";
import { resolveDbConfig } from "../src/lib/db-config";

/**
 * Removes sample (demo) circulars, deals and stores from a database, and archives any active meal
 * plan or shopping list that was built on a sample store, so the household simply makes a new one.
 *
 *   npm run db:purge-demo            # dry run: counts only, changes nothing
 *   npm run db:purge-demo -- --apply # does it, in one transaction
 *
 * Uses the same connection settings as the app (DATABASE_URL / TURSO_DATABASE_URL + token), so point
 * it at production by running it with the production env vars (e.g. after `vercel env pull`).
 * Nothing real is touched: every statement is limited to rows whose source is 'demo', or to plans
 * and lists that point at a demo store or deal.
 */
const DEMO_STORES = `select id from stores where source = 'demo'`;
const DEMO_DEALS = `select id from deals where source = 'demo'`;
const PLAN_ON_DEMO = `status in ('active', 'draft') and exists (select 1 from json_each(json_extract(summary, '$.storeIds')) j where j.value in (${DEMO_STORES}))`;
const LIST_ON_DEMO = `status = 'active' and (plan_id in (select id from meal_plans where ${PLAN_ON_DEMO}) or id in (select list_id from shopping_list_items where deal_id in (${DEMO_DEALS}) or store_id in (${DEMO_STORES})))`;

const COUNTS: [string, string][] = [
  ["demo deals", `select count(*) as n from deals where source = 'demo'`],
  ["votes on demo deals", `select count(*) as n from deal_votes where deal_id in (${DEMO_DEALS})`],
  ["demo circulars", `select count(*) as n from circulars where source = 'demo'`],
  ["demo stores", `select count(*) as n from stores where source = 'demo'`],
  ["demo price history rows (should be 0)", `select count(*) as n from price_observations where source = 'demo'`],
  ["demo ingestion runs", `select count(*) as n from ingestion_runs where source = 'demo'`],
  ["active meal plans built on demo stores", `select count(*) as n from meal_plans where ${PLAN_ON_DEMO}`],
  ["active shopping lists using demo deals/stores", `select count(*) as n from shopping_lists where ${LIST_ON_DEMO}`],
  ["list items pointing at a demo deal", `select count(*) as n from shopping_list_items where deal_id in (${DEMO_DEALS})`],
];

async function main() {
  const apply = process.argv.includes("--apply");
  const cfg = resolveDbConfig();
  const c = createClient(cfg);
  console.log(`Database: ${cfg.url.replace(/\?.*$/, "")} (from ${cfg.source || "default"})`);
  for (const [label, q] of COUNTS) console.log(`  ${label}: ${(await c.execute(q)).rows[0].n}`);
  if (!apply) {
    console.log("\nDry run: nothing changed. Re-run with --apply to purge.");
    return;
  }
  const now = Date.now();
  const steps: InStatement[] = [
    // Plans and lists first, while the demo rows they point at still exist to be matched.
    { sql: `update shopping_lists set status = 'archived', updated_at = ? where ${LIST_ON_DEMO}`, args: [now] },
    `update meal_plans set status = 'archived' where ${PLAN_ON_DEMO}`,
    `update shopping_list_items set deal_id = null where deal_id in (${DEMO_DEALS})`,
    `delete from deal_votes where deal_id in (${DEMO_DEALS})`,
    `delete from deals where source = 'demo'`,
    `delete from circulars where source = 'demo'`,
    `delete from stores where source = 'demo'`,
    `delete from price_observations where source = 'demo'`,
    `delete from ingestion_runs where source = 'demo'`,
  ];
  const res = await c.batch(steps, "write");
  const labels = ["lists archived", "plans archived", "list items unlinked", "votes deleted", "deals deleted", "circulars deleted", "stores deleted", "price rows deleted", "runs deleted"];
  console.log("\nApplied in one transaction:");
  res.forEach((r, i) => console.log(`  ${labels[i]}: ${r.rowsAffected}`));
  console.log("\nAfter:");
  for (const [label, q] of COUNTS) console.log(`  ${label}: ${(await c.execute(q)).rows[0].n}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
