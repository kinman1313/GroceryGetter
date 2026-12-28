import { createHmac, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Deal } from "@/db/schema";
import { CATALOG_BY_ID } from "@/data/catalog";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email";
import { weeklyDealsDigestEmail, type DigestDealItem } from "@/lib/email/templates";
import { dealNameFitsProduct } from "@/lib/normalize/match";
import { track } from "./events";

const BATCH = 200;
const TOP_DEALS_COUNT = 4;

/** Circular week identifier (YYYY-MM-DD of the most recent Wednesday in UTC) so retries in the same week are idempotent. */
export function digestWeekKey(now = Date.now()): string {
  const d = new Date(now);
  const diff = (d.getUTCDay() + 7 - 3) % 7;
  d.setUTCDate(d.getUTCDate() - diff);
  return d.toISOString().slice(0, 10);
}

function signUserId(userId: string): string {
  return createHmac("sha256", env.authSecret).update(`weekly-digest-unsub|${userId}`).digest("hex").slice(0, 32);
}

/** Signed token for one-click unsubscribe links (no login required). */
export function digestUnsubscribeToken(userId: string): string {
  return `${userId}.${signUserId(userId)}`;
}

/** Verifies a signed unsubscribe token and returns the userId, or null if tampered/malformed. */
export function verifyDigestUnsubscribeToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0 || dot >= token.length - 1) return null;
  const userId = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = signUserId(userId);
  if (sig.length !== expected.length) return null;
  try {
    if (!timingSafeEqual(Buffer.from(sig, "utf8"), Buffer.from(expected, "utf8"))) return null;
  } catch {
    return null;
  }
  return userId;
}

/** Updates a user's weekly digest opt-in flag (used by one-click unsubscribe and re-subscribe). */
export async function setWeeklyDigestOptIn(userId: string, optIn: boolean): Promise<boolean> {
  const db = await getDb();
  const [profile] = await db.select({ userId: schema.profiles.userId }).from(schema.profiles).where(eq(schema.profiles.userId, userId)).limit(1);
  if (!profile) return false;
  await db
    .update(schema.profiles)
    .set({ weeklyDigestOptIn: optIn, updatedAt: Date.now() })
    .where(eq(schema.profiles.userId, userId));
  await track(userId, optIn ? "email.weekly_digest_resubscribed" : "email.weekly_digest_unsubscribed", {});
  return true;
}

function fmtDealPrice(d: Deal): string {
  if (d.priceCents != null) {
    const base = `$${(d.priceCents / 100).toFixed(2)}`;
    return d.dealType === "per_lb" ? `${base}/lb` : base;
  }
  return d.rawPriceText?.trim() || "On sale";
}

function fmtUnitPrice(d: Deal): string | null {
  if (d.pricePerUnitMicros == null || !d.packageUnit) return null;
  const per = d.pricePerUnitMicros / 1e6;
  if (d.packageUnit === "oz") return per * 16 >= 1 ? `$${(per * 16).toFixed(2)}/lb` : `${(per * 100).toFixed(1)}¢/oz`;
  if (d.packageUnit === "floz") return `${(per * 100).toFixed(1)}¢/fl oz`;
  return `$${per.toFixed(2)} ea`;
}

function cleanDealName(d: Deal): string {
  const raw = d.rawName.trim();
  if (raw.length <= 54) return raw;
  return `${raw.slice(0, 51).trimEnd()}…`;
}

type ZipDigestData = { deals: Deal[]; chainsCount: number };

async function loadZipHeavyDeals(zip: string, now: number, cache: Map<string, ZipDigestData>): Promise<ZipDigestData> {
  const cached = cache.get(zip);
  if (cached) return cached;
  const db = await getDb();
  const where = [
    eq(schema.deals.zip, zip),
    gte(schema.deals.validTo, now - 86400000),
    eq(schema.deals.isFood, true),
    sql`${schema.deals.status} != 'dead'`,
    isNotNull(schema.deals.canonicalId),
    gte(schema.deals.matchConfidence, 0.5),
    gte(schema.deals.discountPct, 0.2),
    // Walmart's affiliate terms forbid price alerts on its products, and an everyday price is not a deal anyway.
    ne(schema.deals.source, "walmart"),
    eq(schema.deals.everyday, false),
    ...(env.demoDealsAllowed ? [] : [ne(schema.deals.source, "demo")]),
  ];
  const rows = await db
    .select()
    .from(schema.deals)
    .where(and(...where))
    .orderBy(desc(schema.deals.discountPct), desc(schema.deals.dealScore))
    .limit(200);
  const valid = rows.filter((d) => !d.canonicalId || dealNameFitsProduct(d.rawName, d.canonicalId));
  const chainsCount = new Set(valid.map((d) => d.chainSlug)).size;
  const out = { deals: valid, chainsCount };
  cache.set(zip, out);
  return out;
}

function pickUserTopDeals(rows: Deal[], allergens: string[], limit = TOP_DEALS_COUNT): { top: DigestDealItem[]; totalMatching: number } {
  const blocked = new Set(allergens);
  const safe = rows.filter((d) => {
    if (!d.canonicalId) return false;
    const prod = CATALOG_BY_ID[d.canonicalId];
    if (!prod) return true;
    return !prod.tags.some((t) => blocked.has(t));
  });

  const seenProducts = new Set<string>();
  const top: DigestDealItem[] = [];
  for (const d of safe) {
    if (!d.canonicalId || seenProducts.has(d.canonicalId)) continue;
    seenProducts.add(d.canonicalId);
    top.push({
      name: cleanDealName(d),
      chainName: d.chainName,
      priceText: fmtDealPrice(d),
      discountPct: d.discountPct ?? 0,
      unitPriceText: fmtUnitPrice(d),
    });
    if (top.length >= limit) break;
  }
  return { top, totalMatching: seenProducts.size ? Math.max(seenProducts.size, safe.length) : 0 };
}

/**
 * Wednesday morning cron job: sends each opted-in, onboarded member their top 4 steepest local deals
 * and a one-tap link to build this week's plan. Idempotent per user + circular week.
 */
export async function sendWeeklyDigests(
  now = Date.now(),
  opts: { limit?: number } = {},
): Promise<{ weekKey: string; sent: number; skipped: number; failed: number; disabled?: true }> {
  const weekKey = digestWeekKey(now);
  if (!env.email.enabled) return { weekKey, sent: 0, skipped: 0, failed: 0, disabled: true };

  const db = await getDb();
  const due = await db
    .select({
      userId: schema.users.id,
      email: schema.users.email,
      name: schema.users.name,
      zip: schema.profiles.zip,
      city: schema.profiles.city,
      state: schema.profiles.state,
      allergens: schema.profiles.allergens,
    })
    .from(schema.users)
    .innerJoin(schema.profiles, eq(schema.profiles.userId, schema.users.id))
    .where(
      and(
        eq(schema.users.isGuest, false),
        eq(schema.profiles.onboarded, true),
        eq(schema.profiles.weeklyDigestOptIn, true),
        isNotNull(schema.profiles.zip),
        or(isNull(schema.users.lastDigestWeek), ne(schema.users.lastDigestWeek, weekKey)),
      ),
    )
    .limit(opts.limit ?? BATCH);

  const zipCache = new Map<string, ZipDigestData>();
  const baseUrl = env.appUrl.replace(/\/$/, "");
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of due) {
    const zip = row.zip;
    if (!zip) {
      skipped++;
      continue;
    }
    const { deals, chainsCount } = await loadZipHeavyDeals(zip, now, zipCache);
    const { top, totalMatching } = pickUserTopDeals(deals, row.allergens ?? []);
    if (top.length === 0) {
      skipped++;
      continue;
    }

    const locationLabel = row.city && row.state ? `${row.city}, ${row.state}` : row.city ? row.city : `ZIP ${zip}`;
    const token = encodeURIComponent(digestUnsubscribeToken(row.userId));
    const unsubscribeUrl = `${baseUrl}/api/email/unsubscribe?token=${token}`;
    const oneClickUnsubscribeUrl = `${baseUrl}/api/email/unsubscribe?token=${token}`;

    try {
      await sendEmail(
        weeklyDealsDigestEmail({
          to: row.email,
          name: row.name,
          locationLabel,
          chainsCount: Math.max(1, chainsCount),
          heavyDealsCount: totalMatching,
          deals: top,
          appUrl: env.appUrl,
          unsubscribeUrl,
          oneClickUnsubscribeUrl,
        }),
        `weekly-digest/${row.userId}/${weekKey}`,
      );
      await db.update(schema.users).set({ lastDigestWeek: weekKey }).where(eq(schema.users.id, row.userId));
      await track(row.userId, "email.weekly_digest_sent", { weekKey, zip, dealsShown: top.length });
      sent++;
    } catch (err) {
      console.error("[weekly-digest] send failed", row.userId, err instanceof Error ? err.message : err);
      failed++;
    }
  }

  return { weekKey, sent, skipped, failed };
}