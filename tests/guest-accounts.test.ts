import { describe, it, expect, beforeAll, afterEach, vi } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A throwaway database, a fake Resend key and a fixed secret, set before the app modules read them.
const dir = mkdtempSync(path.join(tmpdir(), "gg-guest-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;
process.env.RESEND_API_KEY = "re_test_dummy";
process.env.AUTH_SECRET = "guest-test-secret-guest-test-secret-0000";
delete process.env.VERCEL_ENV;
delete process.env.ALLOW_DEMO_DEALS;

const { getDb, schema } = await import("@/db");
const { eq, and, like } = await import("drizzle-orm");
const { NextRequest } = await import("next/server");
const guests = await import("@/lib/services/guests");
const { signup, login } = await import("@/lib/services/users");
const { addPantryItem, listPantry } = await import("@/lib/services/pantry");
const { sendTrialReminders } = await import("@/lib/services/trial-reminders");
const { adminOverview } = await import("@/lib/services/admin");
const { proAccess, PRO_TRIAL_DAYS, DAY_MS } = await import("@/lib/auth/access");
const { AuthError } = await import("@/lib/auth");
const { signSession, verifySessionToken, SESSION_COOKIE } = await import("@/lib/auth/session");
const { route } = await import("@/lib/api");
const { proxy } = await import("@/proxy");

const PW = "correct horse battery 9";
let n = 0;
const email = () => `real${++n}@example.com`;
const db = async () => getDb();
const userRow = async (id: string) => (await (await db()).select().from(schema.users).where(eq(schema.users.id, id)))[0];
const eventCount = async (name: string, userId?: string) => (await (await db()).select().from(schema.events).where(userId ? and(eq(schema.events.name, name), eq(schema.events.userId, userId)) : eq(schema.events.name, name))).length;

beforeAll(async () => { await getDb(); }, 60000);
afterEach(() => vi.unstubAllGlobals());

describe("starting a guest session", () => {
  it("creates a working user, household and profile that nobody can sign in to", async () => {
    const g = await guests.createGuest({ ip: "10.0.0.1" });
    expect(g.isGuest).toBe(true);
    expect(g.name).toBe("Guest");
    expect(g.trialEndsAt).toBeNull();
    expect(guests.isGuestEmail(g.email)).toBe(true);
    expect(g.email.endsWith("@guest.invalid")).toBe(true);
    const d = await db();
    expect((await d.select().from(schema.households).where(eq(schema.households.id, g.householdId!)))[0].ownerId).toBe(g.id);
    expect(await d.select().from(schema.householdMembers).where(eq(schema.householdMembers.userId, g.id))).toHaveLength(1);
    const [profile] = await d.select().from(schema.profiles).where(eq(schema.profiles.userId, g.id));
    expect(profile.onboarded).toBe(false);
    // No password, not even an empty one, matches the placeholder account.
    for (const pw of ["", "!", PW, g.id]) await expect(login(g.email, pw)).rejects.toMatchObject({ status: 401 });
    expect(await eventCount("guest.started", g.id)).toBe(1);
  });

  it("gives guests the Pro experience as a preview, with no trial clock and no way to look paid", () => {
    const a = proAccess({ plan: "free", planSource: "none", planCancelAt: null, planRenewsAt: null, role: "user", trialEndsAt: null, isGuest: true }, Date.now(), false);
    expect(a).toEqual({ isPro: true, paid: false, trial: null, trialEnded: false, guest: true });
    // A member is unaffected by the new flag.
    expect(proAccess({ plan: "free", planSource: "none", planCancelAt: null, planRenewsAt: null, role: "user", trialEndsAt: null, isGuest: false }, Date.now(), false)).toMatchObject({ isPro: false, guest: false });
  });

  it("limits how fast one connection can start guest sessions, without storing its address", async () => {
    const ip = "203.0.113.7";
    for (let i = 0; i < guests.GUEST_PER_IP_PER_HOUR; i++) await guests.createGuest({ ip });
    await expect(guests.createGuest({ ip })).rejects.toMatchObject({ status: 429 });
    // Another connection is unaffected, and so is one we can't identify.
    await expect(guests.createGuest({ ip: "203.0.113.8" })).resolves.toBeTruthy();
    await expect(guests.createGuest({ ip: null })).resolves.toBeTruthy();
    // After an hour the connection is welcome again.
    await expect(guests.createGuest({ ip, now: Date.now() + 61 * 60000 })).resolves.toBeTruthy();
    // The stored tag is a hash, never the address.
    const tags = (await (await db()).select().from(schema.events).where(eq(schema.events.name, "guest.started"))).map((e) => JSON.stringify(e.props));
    expect(tags.some((t) => t.includes(ip))).toBe(false);
    expect(guests.ipTag(ip)).toMatch(/^[0-9a-f]{16}$/);
    expect(guests.ipTag(null)).toBeNull();
    expect(guests.ipTag("unknown")).toBeNull();
  });
});

describe("creating an account from a guest session", () => {
  it("converts the same account in place: the pantry comes along and the 28-day trial starts now", async () => {
    const g = await guests.createGuest({ ip: "10.0.1.1" });
    await (await db()).update(schema.profiles).set({ zip: "60614", onboarded: true, allergens: ["fish"] }).where(eq(schema.profiles.userId, g.id));
    await addPantryItem(g.householdId!, g.id, { label: "Olive oil", canonicalId: "olive_oil" });
    const e = email();
    const before = Date.now();
    const u = await signup({ email: e.toUpperCase(), password: PW, name: "Sam Rivera" }, { guestId: g.id });
    expect(u.id).toBe(g.id);
    expect(u.householdId).toBe(g.householdId);
    expect(u.isGuest).toBe(false);
    expect(u.email).toBe(e);
    expect(u.name).toBe("Sam Rivera");
    expect(u.role).toBe("user");
    expect(u.trialEndsAt!).toBeGreaterThanOrEqual(before + PRO_TRIAL_DAYS * DAY_MS);
    expect(u.trialEndsAt!).toBeLessThanOrEqual(Date.now() + PRO_TRIAL_DAYS * DAY_MS);
    const pantry = await listPantry(g.householdId!);
    expect(pantry.map((p) => p.label)).toEqual(["Olive oil"]);
    const [profile] = await (await db()).select().from(schema.profiles).where(eq(schema.profiles.userId, g.id));
    expect(profile).toMatchObject({ zip: "60614", onboarded: true, allergens: ["fish"] });
    expect((await (await db()).select().from(schema.households).where(eq(schema.households.id, g.householdId!)))[0].name).toBe("Sam's household");
    expect(proAccess(u, Date.now(), false)).toMatchObject({ isPro: true, guest: false, trial: { daysLeft: PRO_TRIAL_DAYS } });
    // They can now sign in with the new credentials, and the funnel sees one signup that came from a guest.
    await expect(login(e, PW)).resolves.toMatchObject({ id: g.id });
    expect(await eventCount("guest.claimed", g.id)).toBe(1);
    const [signupEvent] = await (await db()).select().from(schema.events).where(and(eq(schema.events.name, "user.signup"), eq(schema.events.userId, g.id)));
    expect(signupEvent.props).toMatchObject({ fromGuest: true, trialDays: PRO_TRIAL_DAYS });
  });

  it("takes the ZIP typed at sign-up only when the guest never chose one", async () => {
    const withZip = await guests.createGuest({ ip: "10.0.1.2" });
    await (await db()).update(schema.profiles).set({ zip: "75013" }).where(eq(schema.profiles.userId, withZip.id));
    await signup({ email: email(), password: PW, name: "A", zip: "60614" }, { guestId: withZip.id });
    expect((await (await db()).select().from(schema.profiles).where(eq(schema.profiles.userId, withZip.id)))[0].zip).toBe("75013");
    const noZip = await guests.createGuest({ ip: "10.0.1.3" });
    await signup({ email: email(), password: PW, name: "B", zip: "60614" }, { guestId: noZip.id });
    expect((await (await db()).select().from(schema.profiles).where(eq(schema.profiles.userId, noZip.id)))[0].zip).toBe("60614");
  });

  it("keeps the guest untouched when the sign-up is refused", async () => {
    const taken = email();
    await signup({ email: taken, password: PW, name: "Taken" });
    const g = await guests.createGuest({ ip: "10.0.1.4" });
    await expect(signup({ email: taken, password: PW, name: "Dup" }, { guestId: g.id })).rejects.toMatchObject({ status: 409 });
    await expect(signup({ email: "nope", password: PW, name: "Bad" }, { guestId: g.id })).rejects.toMatchObject({ status: 400 });
    await expect(signup({ email: email(), password: "short", name: "Bad" }, { guestId: g.id })).rejects.toMatchObject({ status: 400 });
    expect((await userRow(g.id)).isGuest).toBe(true);
  });

  it("makes an admin-listed email an admin on conversion, with no trial clock", async () => {
    process.env.ADMIN_EMAILS = "boss@example.com";
    try {
      const g = await guests.createGuest({ ip: "10.0.1.5" });
      const u = await signup({ email: "boss@example.com", password: PW, name: "Boss" }, { guestId: g.id });
      expect(u).toMatchObject({ id: g.id, role: "admin", plan: "pro", planSource: "admin", trialEndsAt: null, isGuest: false });
    } finally { delete process.env.ADMIN_EMAILS; }
  });

  it("joining a household by invite code starts a fresh account and discards the guest sandbox", async () => {
    const owner = await signup({ email: email(), password: PW, name: "Owner" });
    const [h] = await (await db()).select().from(schema.households).where(eq(schema.households.id, owner.householdId!));
    const g = await guests.createGuest({ ip: "10.0.1.6" });
    const u = await signup({ email: email(), password: PW, name: "Joiner", inviteCode: h.inviteCode }, { guestId: g.id });
    expect(u.id).not.toBe(g.id);
    expect(u.householdId).toBe(owner.householdId);
    expect(await userRow(g.id)).toBeUndefined();
    expect(await (await db()).select().from(schema.households).where(eq(schema.households.id, g.householdId!))).toHaveLength(0);
  });

  it("ignores a guestId that belongs to a real member", async () => {
    const member = await signup({ email: email(), password: PW, name: "Member" });
    const u = await signup({ email: email(), password: PW, name: "Other" }, { guestId: member.id });
    expect(u.id).not.toBe(member.id);
    expect((await userRow(member.id)).email).toBe(member.email);
  });
});

describe("discarding and purging guests", () => {
  it("discardGuest removes a guest and everything of theirs, and never a member", async () => {
    const g = await guests.createGuest({ ip: "10.0.2.1" });
    await addPantryItem(g.householdId!, g.id, { label: "Rice", canonicalId: "rice" });
    expect(await guests.discardGuest(g.id)).toBe(true);
    expect(await userRow(g.id)).toBeUndefined();
    expect(await (await db()).select().from(schema.pantryItems).where(eq(schema.pantryItems.householdId, g.householdId!))).toHaveLength(0);
    expect(await (await db()).select().from(schema.events).where(eq(schema.events.userId, g.id))).toHaveLength(0);
    const member = await signup({ email: email(), password: PW, name: "Keep" });
    expect(await guests.discardGuest(member.id)).toBe(false);
    expect(await guests.discardGuest(null)).toBe(false);
    expect(await guests.discardGuest("no-such-user")).toBe(false);
    expect(await userRow(member.id)).toBeTruthy();
  });

  it("purges only guests idle for 14 days: fresh guests, members and old members stay", async () => {
    const d = await db();
    const now = Date.UTC(2026, 11, 20, 12);
    const stale = await guests.createGuest({ ip: "10.0.3.1", now: now - 20 * DAY_MS });
    const staleNoSeen = await guests.createGuest({ ip: "10.0.3.2", now: now - 30 * DAY_MS });
    await d.update(schema.users).set({ lastSeenAt: null, createdAt: now - 30 * DAY_MS }).where(eq(schema.users.id, staleNoSeen.id));
    const fresh = await guests.createGuest({ ip: "10.0.3.3", now: now - 2 * DAY_MS });
    const borderline = await guests.createGuest({ ip: "10.0.3.4", now: now - 13 * DAY_MS });
    const oldMember = await signup({ email: email(), password: PW, name: "Old Member" });
    await d.update(schema.users).set({ lastSeenAt: now - 400 * DAY_MS, createdAt: now - 400 * DAY_MS }).where(eq(schema.users.id, oldMember.id));
    await addPantryItem(stale.householdId!, stale.id, { label: "Pasta", canonicalId: "pasta" });

    const purged = await guests.purgeStaleGuests(now);
    expect(purged).toBe(2);
    expect(await userRow(stale.id)).toBeUndefined();
    expect(await userRow(staleNoSeen.id)).toBeUndefined();
    expect(await d.select().from(schema.households).where(eq(schema.households.id, stale.householdId!))).toHaveLength(0);
    expect(await d.select().from(schema.pantryItems).where(eq(schema.pantryItems.householdId, stale.householdId!))).toHaveLength(0);
    expect(await userRow(fresh.id)).toBeTruthy();
    expect(await userRow(borderline.id)).toBeTruthy();
    expect(await userRow(oldMember.id)).toBeTruthy();
    expect(await d.select().from(schema.households).where(eq(schema.households.id, oldMember.householdId!))).toHaveLength(1);
    // A second run finds nothing more to do.
    expect(await guests.purgeStaleGuests(now)).toBe(0);
  });

  it("purges in batches", async () => {
    const now = Date.now() + 100 * DAY_MS;
    for (let i = 0; i < 3; i++) await guests.createGuest({ ip: `10.0.4.${i}`, now: now - 50 * DAY_MS });
    const first = await guests.purgeStaleGuests(now, 14, 2);
    expect(first).toBe(2);
  });
});

describe("scanning a new ZIP for a guest", () => {
  const addCircular = async (zip: string, source = "flipp") => (await db()).insert(schema.circulars).values({ id: `c_${zip}_${source}`, source, externalId: `x_${zip}`, chainSlug: "kroger", chainName: "Kroger", zip, validFrom: Date.now() - DAY_MS, validTo: Date.now() + 3 * DAY_MS, fetchedAt: Date.now() });

  it("lets a guest use a ZIP we already cover at no cost, however many times", async () => {
    await addCircular("60614");
    const g = await guests.createGuest({ ip: "10.0.5.1" });
    for (let i = 0; i < 6; i++) await expect(guests.guestMayUseZip(g.id, "60614")).resolves.toEqual({ ok: true, scan: false });
  });

  it("does not count demo ads as coverage on the live site", async () => {
    await addCircular("98101", "demo");
    const g = await guests.createGuest({ ip: "10.0.5.2" });
    // Away from production (local dev, tests) sample ads are real enough to show, so no scan is needed.
    await expect(guests.guestMayUseZip(g.id, "98101")).resolves.toMatchObject({ ok: true, scan: false });
    // On the live site they never count: the ZIP still needs a real scan.
    process.env.VERCEL_ENV = "production";
    try { await expect(guests.guestMayUseZip(g.id, "98101")).resolves.toMatchObject({ ok: true, scan: true }); }
    finally { delete process.env.VERCEL_ENV; }
  });

  it("allows each guest a few new-ZIP scans, then points them to an account", async () => {
    const g = await guests.createGuest({ ip: "10.0.5.3" });
    for (let i = 0; i < guests.GUEST_NEW_ZIPS_PER_GUEST; i++) {
      await expect(guests.guestMayUseZip(g.id, `7000${i}`)).resolves.toEqual({ ok: true, scan: true });
      await guests.recordGuestZipScan(g.id, `7000${i}`);
    }
    const r = await guests.guestMayUseZip(g.id, "70009");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/Create a free account/);
    // A covered ZIP is still fine for them, and another guest is unaffected.
    await addCircular("70001");
    await expect(guests.guestMayUseZip(g.id, "70001")).resolves.toMatchObject({ ok: true });
    const other = await guests.createGuest({ ip: "10.0.5.4" });
    await expect(guests.guestMayUseZip(other.id, "70009")).resolves.toMatchObject({ ok: true, scan: true });
  });

  it("caps new-ZIP scans across all guests per day", async () => {
    const d = await db();
    const sentinel = await guests.createGuest({ ip: "10.0.5.5" });
    for (let i = 0; i < guests.GUEST_NEW_ZIP_SCANS_PER_DAY; i++) await d.insert(schema.events).values({ id: `scan_${i}_${n}`, userId: `someone_${i}`, name: "guest.zip_scan", props: { zip: "80000" } });
    expect((await guests.guestMayUseZip(sentinel.id, "80001")).ok).toBe(false);
    // Yesterday's scans stop counting after a day.
    expect((await guests.guestMayUseZip(sentinel.id, "80001", Date.now() + 25 * 3600000)).ok).toBe(true);
    await d.delete(schema.events).where(like(schema.events.id, "scan_%"));
  });
});

describe("what a guest session is allowed to reach", () => {
  it("answers a guest-only action with a sign-up prompt the client can act on", async () => {
    const handler = route(async () => { throw new AuthError(403, "Create a free account to scan receipts.", "guest"); });
    const res = await handler(new NextRequest("http://localhost/api/receipts", { method: "POST" }), { params: Promise.resolve({}) });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Create a free account to scan receipts.", code: "guest", signup: "/signup" });
    // Ordinary auth errors are unchanged.
    const plain = await route(async () => { throw new AuthError(402, "GroceryGetter Pro required"); })(new NextRequest("http://localhost/api/plan", { method: "POST" }), { params: Promise.resolve({}) });
    expect(plain.status).toBe(402);
    expect(await plain.json()).toEqual({ error: "GroceryGetter Pro required", upgrade: "/pricing" });
  });

  it("marks guest sessions in the token, and only those", async () => {
    const g = await verifySessionToken(await signSession({ sub: "u1", email: "a@b.co", name: "A", role: "user", guest: true }));
    const m = await verifySessionToken(await signSession({ sub: "u2", email: "a@b.co", name: "A", role: "user" }));
    expect(g).toMatchObject({ sub: "u1", guest: true });
    expect(m).toMatchObject({ sub: "u2", guest: false });
  });

  it("lets a guest reach sign-up and sign-in but still sends a member away from them", async () => {
    const at = async (p: string, guest: boolean | undefined) => {
      const token = await signSession({ sub: "u1", email: "a@b.co", name: "A", role: "user", guest });
      return proxy(new NextRequest(`http://localhost${p}`, { headers: { cookie: `${SESSION_COOKIE}=${token}` } }));
    };
    for (const p of ["/signup", "/login"]) {
      expect((await at(p, true)).headers.get("location")).toBeNull();
      expect((await at(p, undefined)).headers.get("location")).toBe("http://localhost/app");
    }
    // The app itself is open to a guest, and the login wall still holds for a visitor with no session.
    expect((await at("/app", true)).headers.get("location")).toBeNull();
    const anon = await proxy(new NextRequest("http://localhost/app/plan"));
    expect(anon.headers.get("location")).toContain("/login?next=%2Fapp%2Fplan");
  });
});

describe("keeping guests out of the numbers and the inbox", () => {
  it("never emails a guest a trial reminder", async () => {
    const d = await db();
    const g = await guests.createGuest({ ip: "10.0.6.1" });
    // Even if a guest row somehow carried a trial date inside the reminder window.
    await d.update(schema.users).set({ trialEndsAt: Date.now() + DAY_MS }).where(eq(schema.users.id, g.id));
    const sentTo: string[] = [];
    vi.stubGlobal("fetch", async (...args: [string, RequestInit]) => { sentTo.push(JSON.parse(String(args[1].body)).to[0]); return new Response(JSON.stringify({ id: "email_1" }), { status: 200 }); });
    const r = await sendTrialReminders();
    expect(sentTo.some((t) => t.endsWith("@guest.invalid"))).toBe(false);
    expect(r.failed).toBe(0);
    expect((await userRow(g.id)).trialReminderSentAt).toBeNull();
  });

  it("counts guests on their own, not as users, plans or funnel steps", async () => {
    const d = await db();
    const before = await adminOverview();
    const g = await guests.createGuest({ ip: "10.0.6.2" });
    await d.insert(schema.mealPlans).values({ id: `plan_${n}`, householdId: g.householdId!, createdBy: g.id, weekStart: Date.now(), status: "active", constraints: {} as never, summary: {} as never });
    expect(await d.select().from(schema.mealPlans).where(eq(schema.mealPlans.householdId, g.householdId!))).toHaveLength(1);
    await d.insert(schema.events).values({ id: `ev_${n}`, userId: g.id, name: "plan.generated", props: {} });
    const after = await adminOverview();
    expect(after.users.total).toBe(before.users.total);
    expect(after.users.newWeek).toBe(before.users.newWeek);
    expect(after.guests.active).toBe(before.guests.active + 1);
    expect(after.funnel["plan.generated"] ?? 0).toBe(before.funnel["plan.generated"] ?? 0);
    expect(after.funnel["guest.started"]).toBeGreaterThan(0);
    expect(after.plans.total).toBe(before.plans.total);
    // Once they sign up, their activity is real engagement and does count.
    await signup({ email: email(), password: PW, name: "Now Real" }, { guestId: g.id });
    const converted = await adminOverview();
    expect(converted.users.total).toBe(before.users.total + 1);
    expect(converted.funnel["plan.generated"] ?? 0).toBe((before.funnel["plan.generated"] ?? 0) + 1);
    expect(converted.guests.active).toBe(before.guests.active);
    expect(converted.plans.total).toBe(before.plans.total + 1);
  });
});
