import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { affiliateSummary } from "./cart";
import { priceHistoryStats } from "@/lib/prices/store";
import { benchmarkStats } from "@/lib/benchmarks";

export async function adminOverview() {
  const db = await getDb();
  const dayAgo = Date.now() - 86400000;
  const weekAgo = Date.now() - 7 * 86400000;
  // People trying the app without an account are counted on their own, never as users, plans or funnel steps.
  const [users] = await db.select({ total: sql<number>`count(*)`, pro: sql<number>`sum(case when plan='pro' then 1 else 0 end)`, trial: sql<number>`sum(case when plan<>'pro' and trial_ends_at > ${Date.now()} then 1 else 0 end)`, newWeek: sql<number>`sum(case when created_at >= ${weekAgo} then 1 else 0 end)` }).from(schema.users).where(eq(schema.users.isGuest, false));
  const [guests] = await db.select({ active: sql<number>`count(*)`, week: sql<number>`sum(case when created_at >= ${weekAgo} then 1 else 0 end)` }).from(schema.users).where(eq(schema.users.isGuest, true));
  const [deals] = await db.select({ total: sql<number>`count(*)`, active: sql<number>`sum(case when status='active' and valid_to >= ${Date.now()} then 1 else 0 end)`, matched: sql<number>`sum(case when canonical_id is not null then 1 else 0 end)`, zips: sql<number>`count(distinct zip)` }).from(schema.deals);
  const [plans] = await db.select({ total: sql<number>`count(*)`, week: sql<number>`sum(case when created_at >= ${weekAgo} then 1 else 0 end)` }).from(schema.mealPlans).where(sql`household_id not in (select household_id from users where is_guest = 1 and household_id is not null)`);
  const [trips] = await db.select({ total: sql<number>`count(*)`, savings: sql<number>`coalesce(sum(savings_cents),0)`, spend: sql<number>`coalesce(sum(total_cents),0)` }).from(schema.trips);
  const runs = await db.select().from(schema.ingestionRuns).orderBy(desc(schema.ingestionRuns.startedAt)).limit(25);
  const circulars = await db.select({ zip: schema.circulars.zip, n: sql<number>`count(*)`, latest: sql<number>`max(fetched_at)` }).from(schema.circulars).where(gte(schema.circulars.validTo, Date.now())).groupBy(schema.circulars.zip);
  const funnel = await db.select({ name: schema.events.name, n: sql<number>`count(*)` }).from(schema.events).where(and(gte(schema.events.createdAt, weekAgo), sql`(user_id is null or name like 'guest.%' or user_id not in (select id from users where is_guest = 1))`)).groupBy(schema.events.name);
  const [votes] = await db.select({ total: sql<number>`count(*)`, day: sql<number>`sum(case when created_at >= ${dayAgo} then 1 else 0 end)` }).from(schema.dealVotes);
  return {
    users: { total: Number(users.total), pro: Number(users.pro ?? 0), trial: Number(users.trial ?? 0), newWeek: Number(users.newWeek ?? 0) },
    guests: { active: Number(guests.active ?? 0), newWeek: Number(guests.week ?? 0) },
    deals: { total: Number(deals.total), active: Number(deals.active ?? 0), matched: Number(deals.matched ?? 0), zips: Number(deals.zips) },
    plans: { total: Number(plans.total), week: Number(plans.week ?? 0) },
    trips: { total: Number(trips.total), savingsCents: Number(trips.savings), spendCents: Number(trips.spend) },
    runs, circulars: circulars.map((c) => ({ zip: c.zip, n: Number(c.n), latest: Number(c.latest) })),
    funnel: Object.fromEntries(funnel.map((f) => [f.name, Number(f.n)])),
    votes: { total: Number(votes.total), day: Number(votes.day ?? 0) },
    affiliate: await affiliateSummary(),
    priceHistory: await priceHistoryStats(),
    benchmarks: await benchmarkStats(),
  };
}
