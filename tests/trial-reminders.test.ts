import { describe, it, expect, vi, beforeAll, afterEach } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A throwaway database and a fake Resend key, set before the app modules read them.
const dir = mkdtempSync(path.join(tmpdir(), "gg-trial-mail-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
process.env.RESEND_API_KEY = "re_test_dummy";
process.env.NEXT_PUBLIC_APP_URL = "https://www.yourgrocerygetter.com";

const { getDb, schema } = await import("@/db");
const { sendTrialReminders } = await import("@/lib/services/trial-reminders");
const { trialEndingEmail } = await import("@/lib/email/templates");
const { eq } = await import("drizzle-orm");

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 12, 5, 30);

type Row = { id: string; trialEndsAt: number | null; plan?: "free" | "pro"; planSource?: "none" | "stripe"; sentAt?: number | null };
const addUser = async (r: Row) => {
  const db = await getDb();
  await db.insert(schema.households).values({ id: `h_${r.id}`, name: "T", inviteCode: r.id.toUpperCase().slice(-8).padStart(8, "Q"), ownerId: r.id });
  await db.insert(schema.users).values({ id: r.id, email: `${r.id}@example.com`, passwordHash: "x", name: `Pat ${r.id}`, householdId: `h_${r.id}`, trialEndsAt: r.trialEndsAt, plan: r.plan ?? "free", planSource: r.planSource ?? "none", trialReminderSentAt: r.sentAt ?? null });
};
const sentAt = async (id: string) => (await (await getDb()).select().from(schema.users).where(eq(schema.users.id, id)))[0].trialReminderSentAt;

type Call = { url: string; headers: Record<string, string>; body: { to: string[]; subject: string; from: string; text: string } };
let calls: Call[] = [];
const mockResend = (fail: Set<string> = new Set()) => vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body));
  calls.push({ url, headers: init.headers as Record<string, string>, body });
  if (fail.has(body.to[0])) return new Response(JSON.stringify({ message: "boom" }), { status: 500 });
  return new Response(JSON.stringify({ id: `email_${calls.length}` }), { status: 200 });
}));

beforeAll(async () => {
  await getDb();
  await addUser({ id: "u_due2", trialEndsAt: NOW + 2 * DAY + 3600000 });
  await addUser({ id: "u_due1", trialEndsAt: NOW + 6 * 3600000 });
  await addUser({ id: "u_later", trialEndsAt: NOW + 10 * DAY });
  await addUser({ id: "u_ended", trialEndsAt: NOW - DAY });
  await addUser({ id: "u_legacy", trialEndsAt: null });
  await addUser({ id: "u_paid", trialEndsAt: NOW + DAY, plan: "pro", planSource: "stripe" });
  await addUser({ id: "u_done", trialEndsAt: NOW + DAY, sentAt: NOW - DAY });
}, 60000);
afterEach(() => { vi.unstubAllGlobals(); calls = []; });

describe("trial-ending reminder emails", () => {
  it("emails only unpaid users whose trial ends within 3 days, once, through Resend", async () => {
    mockResend();
    const r = await sendTrialReminders(NOW);
    expect(r).toEqual({ sent: 2, skipped: 1, failed: 0 });
    expect(calls.map((c) => c.body.to[0]).sort()).toEqual(["u_due1@example.com", "u_due2@example.com"]);
    const c = calls.find((x) => x.body.to[0] === "u_due2@example.com")!;
    expect(c.url).toBe("https://api.resend.com/emails");
    expect(c.headers.Authorization).toBe("Bearer re_test_dummy");
    expect(c.headers["Idempotency-Key"]).toBe("trial-ending/u_due2");
    expect(c.body.from).toBe("GroceryGetter <hello@yourgrocerygetter.com>");
    expect(c.body.subject).toBe("Your GroceryGetter Pro trial ends in 3 days");
    expect(calls.find((x) => x.body.to[0] === "u_due1@example.com")!.body.subject).toBe("Your GroceryGetter Pro trial ends tomorrow");
    expect(await sentAt("u_due2")).toBe(NOW);
    expect(await sentAt("u_paid")).toBe(NOW); // marked, not emailed
    expect(await sentAt("u_later")).toBeNull();
    // The next day's run sends nothing new.
    calls = [];
    expect(await sendTrialReminders(NOW + DAY)).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(calls).toHaveLength(0);
  });

  it("leaves a user unmarked when Resend fails, so tomorrow's run retries, and keeps going", async () => {
    await addUser({ id: "u_bounce", trialEndsAt: NOW + 2 * DAY });
    await addUser({ id: "u_ok", trialEndsAt: NOW + 2 * DAY });
    mockResend(new Set(["u_bounce@example.com"]));
    const r = await sendTrialReminders(NOW);
    expect(r).toMatchObject({ sent: 1, failed: 1 });
    expect(await sentAt("u_bounce")).toBeNull();
    expect(await sentAt("u_ok")).toBe(NOW);
  });

  it("sends nothing and says so when no Resend key is set", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    mockResend();
    expect(await sendTrialReminders(NOW)).toMatchObject({ disabled: true, sent: 0 });
    expect(calls).toHaveLength(0);
    vi.unstubAllEnvs();
  });

  it("writes an honest email: no card on file, what stays free, real prices, escaped name", () => {
    const e = trialEndingEmail({ to: "a@b.c", name: "<Sam> Smith", daysLeft: 3, endsAt: NOW + 3 * DAY, appUrl: "https://www.yourgrocerygetter.com", yearly: true });
    expect(e.text).toContain("you won't be charged");
    expect(e.text).toContain("$5/month or $49.99/year");
    expect(e.text).toContain("https://www.yourgrocerygetter.com/pricing");
    expect(e.html).toContain("&lt;Sam&gt;");
    expect(e.html).not.toContain("<Sam>");
    expect(trialEndingEmail({ to: "a@b.c", name: "", daysLeft: 2, endsAt: NOW, appUrl: "x", yearly: false }).text).toMatch(/^Hi there,[\s\S]*\$5\/month:/);
  });
});
