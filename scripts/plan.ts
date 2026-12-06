import "dotenv/config";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../src/db";
import { generateMealPlan } from "../src/lib/planner";
import { fmtCents } from "../src/lib/money";

/** CLI planner: npm run plan -- 60614 --budget=75 --people=4 --meals=3 --stores=2 --diet=high_protein --no-ai */
async function main() {
  const args = process.argv.slice(2);
  const zip = args.find((a) => /^\d{5}$/.test(a)) || "60614";
  const opt = (k: string, d: string) => args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1] ?? d;
  const db = await getDb();
  const hid = "cli-household";
  const [h] = await db.select().from(schema.households).where(eq(schema.households.id, hid));
  if (!h) await db.insert(schema.households).values({ id: hid, name: "CLI household", inviteCode: "CLI000", ownerId: "cli" });
  const t0 = Date.now();
  const { result, planId } = await generateMealPlan({
    householdId: hid, userId: "cli", useAi: !args.includes("--no-ai"),
    constraints: {
      days: 7, mealsPerDay: Number(opt("meals", "3")), householdSize: Number(opt("people", "4")), budgetCents: Number(opt("budget", "75")) * 100,
      dietTags: opt("diet", "").split(",").filter(Boolean), allergens: opt("allergens", "").split(",").filter(Boolean), dislikes: opt("dislikes", "").split(",").filter(Boolean),
      macroTargets: null, maxStores: Number(opt("stores", "2")), maxPrepMinutes: 45, radiusMiles: Number(opt("radius", "5")), zip,
    },
  });
  console.log(`\nPlan ${planId} in ${((Date.now() - t0) / 1000).toFixed(1)}s · AI: ${result.aiModel ?? "off"}`);
  console.log(`Stores: ${result.stores.map((s) => `${s.name} (${s.distanceMiles} mi)`).join(" + ")}`);
  console.log(`Total ${fmtCents(result.totalCents)} vs retail ${fmtCents(result.retailCents)} → save ${fmtCents(result.savingsCents)} (${Math.round(result.savingsPct * 100)}%), ${Math.round(result.dealCoveragePct * 100)}% on sale, budget ${fmtCents(result.budgetCents)}${result.overBudget ? " OVER" : ""}`);
  console.log(`Macros/person/day: ${JSON.stringify(result.macrosPerPersonPerDay)}`);
  console.log("\n" + result.explanation + "\n");
  for (const s of result.slots) console.log(`  d${s.dayIndex} ${s.mealType.padEnd(9)} ${s.recipe.emoji} ${s.recipe.name.padEnd(38)} ${fmtCents(s.costCents).padStart(7)}  ${s.why}`);
  console.log("\nList:");
  let store = "";
  for (const l of result.list) {
    if (l.storeName !== store) { store = l.storeName; console.log(`\n== ${store}`); }
    console.log(`  [${l.aisle}] ${l.label} — ${l.detail} — ${fmtCents(l.estPriceCents)}`);
  }
  console.log("\nTips:\n - " + result.tips.join("\n - "));
}
main().catch((e) => { console.error(e); process.exit(1); });
