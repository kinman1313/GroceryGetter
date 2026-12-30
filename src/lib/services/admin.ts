import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { affiliateSummary } from "./cart";
import { priceHistoryStats } from "@/lib/prices/store";
import { benchmarkStats } from "@/lib/benchmarks";

type StatusKind = "admin" | "pro" | "trial" | "free";

function accountStatus(
  u: { role: string; plan: string; planSource: string; trialEndsAt: number | null },
  now: number,
): { kind: StatusKind; label: string; trialDaysLeft: number | null } {
  if (u.role === "admin") return { kind: "admin", label: "Admin", trialDaysLeft: null };
  if (u.plan === "pro") return { kind: "pro", label: `Pro (${u.planSource})`, trialDaysLeft: null };
  if (u.trialEndsAt != null && u.trialEndsAt > now) {
    const days = Math.max(1, Math.ceil((u.trialEndsAt - now) / 86400000));
    return { kind: "trial", label: `Trial · ${days}d left`, trialDaysLeft: days };
  }
  if (u.trialEndsAt != null) return { kind: "free", label: "Free (trial ended)", trialDaysLeft: null };
  return { kind: "free", label: "Free", trialDaysLeft: null };
}

export async function adminOverview() {
  const db = await getDb();
  const now = Date.now();
  const dayAgo = now - 86400000;
  const weekAgo = now - 7 * 86400000;
  // People trying the app without an account are counted on their own, never as users, plans or funnel steps.
  const [users] = await db.select({ total: sql<number>`count(*)`, pro: sql<number>`sum(case when plan='pro' then 1 else 0 end)`, trial: sql<number>`sum(case when plan<>'pro' and trial_ends_at > ${now} then 1 else 0 end)`, newWeek: sql<number>`sum(case when created_at >= ${weekAgo} then 1 else 0 end)` }).from(schema.users).where(eq(schema.users.isGuest, false));
  const [guests] = await db.select({ active: sql<number>`count(*)`, week: sql<number>`sum(case when created_at >= ${weekAgo} then 1 else 0 end)` }).from(schema.users).where(eq(schema.users.isGuest, true));
  const [deals] = await db.select({ total: sql<number>`count(*)`, active: sql<number>`sum(case when status='active' and valid_to >= ${now} then 1 else 0 end)`, matched: sql<number>`sum(case when canonical_id is not null then 1 else 0 end)`, zips: sql<number>`count(distinct zip)` }).from(schema.deals);
  const [plans] = await db.select({ total: sql<number>`count(*)`, week: sql<number>`sum(case when created_at >= ${weekAgo} then 1 else 0 end)` }).from(schema.mealPlans).where(sql`household_id not in (select household_id from users where is_guest = 1 and household_id is not null)`);
  const [trips] = await db.select({ total: sql<number>`count(*)`, savings: sql<number>`coalesce(sum(savings_cents),0)`, spend: sql<number>`coalesce(sum(total_cents),0)` }).from(schema.trips);
  const runs = await db.select().from(schema.ingestionRuns).orderBy(desc(schema.ingestionRuns.startedAt)).limit(25);
  const circulars = await db.select({ zip: schema.circulars.zip, n: sql<number>`count(*)`, latest: sql<number>`max(fetched_at)` }).from(schema.circulars).where(gte(schema.circulars.validTo, now)).groupBy(schema.circulars.zip);
  const funnel = await db.select({ name: schema.events.name, n: sql<number>`count(*)` }).from(schema.events).where(and(gte(schema.events.createdAt, weekAgo), sql`(user_id is null or name like 'guest.%' or user_id not in (select id from users where is_guest = 1))`)).groupBy(schema.events.name);
  const [votes] = await db.select({ total: sql<number>`count(*)`, day: sql<number>`sum(case when created_at >= ${dayAgo} then 1 else 0 end)` }).from(schema.dealVotes);

  const planCounts = await db
    .select({ householdId: schema.mealPlans.householdId, n: sql<number>`count(*)` })
    .from(schema.mealPlans)
    .groupBy(schema.mealPlans.householdId);
  const plansByHousehold = new Map(planCounts.map((p) => [p.householdId, Number(p.n)]));

  // Safe display-only columns (never selects passwordHash or Stripe IDs).
  const userRows = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      role: schema.users.role,
      plan: schema.users.plan,
      planSource: schema.users.planSource,
      trialEndsAt: schema.users.trialEndsAt,
      householdId: schema.users.householdId,
      createdAt: schema.users.createdAt,
      lastSeenAt: schema.users.lastSeenAt,
      zip: schema.profiles.zip,
      onboarded: schema.profiles.onboarded,
    })
    .from(schema.users)
    .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
    .where(eq(schema.users.isGuest, false))
    .orderBy(desc(schema.users.createdAt));

  const guestRows = await db
    .select({
      id: schema.users.id,
      householdId: schema.users.householdId,
      createdAt: schema.users.createdAt,
      lastSeenAt: schema.users.lastSeenAt,
      zip: schema.profiles.zip,
      onboarded: schema.profiles.onboarded,
    })
    .from(schema.users)
    .leftJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
    .where(eq(schema.users.isGuest, true))
    .orderBy(desc(sql`coalesce(${schema.users.lastSeenAt}, ${schema.users.createdAt})`))
    .limit(50);

  return {
    users: { total: Number(users.total), pro: Number(users.pro ?? 0), trial: Number(users.trial ?? 0), newWeek: Number(users.newWeek ?? 0) },
    guests: { active: Number(guests.active ?? 0), newWeek: Number(guests.week ?? 0) },
    userList: userRows.map((u) => {
      const status = accountStatus(u, now);
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        statusKind: status.kind,
        statusLabel: status.label,
        zip: u.zip ?? null,
        onboarded: Boolean(u.onboarded),
        plans: u.householdId ? (plansByHousehold.get(u.householdId) ?? 0) : 0,
        createdAt: Number(u.createdAt),
        lastSeenAt: u.lastSeenAt != null ? Number(u.lastSeenAt) : null,
      };
    }),
    guestList: guestRows.map((g) => ({
      id: g.id,
      zip: g.zip ?? null,
      onboarded: Boolean(g.onboarded),
      plans: g.householdId ? (plansByHousehold.get(g.householdId) ?? 0) : 0,
      createdAt: Number(g.createdAt),
      lastSeenAt: g.lastSeenAt != null ? Number(g.lastSeenAt) : null,
    })),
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