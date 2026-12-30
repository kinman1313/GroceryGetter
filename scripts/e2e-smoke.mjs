// End-to-end smoke test against a production build, offline (demo circulars).
// Usage: npm run build && npm run test:e2e   (set E2E_BASE_URL to test a running deployment instead)
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
// Playwright is resolved via require so a globally pre-installed copy (CI images) works as well as a local devDependency.
const { chromium } = createRequire(import.meta.url)("playwright");

const PORT = Number(process.env.E2E_PORT || 3123);
const external = process.env.E2E_BASE_URL;
const base = external || `http://127.0.0.1:${PORT}`;
const stamp = Date.now();
const email = `smoke+${stamp}@example.com`;
const adminEmail = `admin+${stamp}@example.com`;
const password = "smoke-pass-123";
let server = null;

async function waitFor(url, ms = 90000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { const r = await fetch(url); if (r.ok || r.status === 307 || r.status === 308) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server did not start at ${url}`);
}

function startServer() {
  rmSync("data/e2e.db", { force: true }); rmSync("data/e2e.db-journal", { force: true });
  mkdirSync("data", { recursive: true });
  const env = { ...process.env, PORT: String(PORT), DATABASE_URL: "file:./data/e2e.db", DEAL_SOURCE_MODE: "demo", NEXT_PUBLIC_APP_URL: base, AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0000", ADMIN_EMAILS: adminEmail, DISABLE_AI: "1", STRIPE_SECRET_KEY: "", STRIPE_PRICE_ID_PRO_MONTHLY: "" };
  server = spawn("npx", ["next", "start", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  server.stdout.on("data", (d) => process.env.E2E_VERBOSE && process.stdout.write(d));
  server.stderr.on("data", (d) => process.stderr.write(d));
}

// A tiny one-page text PDF (an e-receipt), built by hand so the smoke test needs no fixtures.
function receiptPdf(lines) {
  const esc = (t) => t.replace(/[\\()]/g, (c) => `\\${c}`);
  const stream = `BT /F1 11 Tf 14 TL 40 760 Td ${lines.map((l) => `(${esc(l)}) Tj T*`).join(" ")} ET`;
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>", `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>"];
  let out = "%PDF-1.4\n"; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const steps = [];
async function step(name, fn) { const t0 = Date.now(); try { await fn(); steps.push([name, "ok", Date.now() - t0]); console.log(`  ✓ ${name} (${Date.now() - t0} ms)`); } catch (e) { steps.push([name, "FAIL", Date.now() - t0]); console.log(`  ✗ ${name}: ${e.message}`); throw e; } }

async function main() {
  if (!external) { startServer(); await waitFor(`${base}/login`); }
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message));
  // Session cookies are Secure in production builds, so call the API from inside the page (same cookie jar as the browser).
  const apiFrom = (pg) => async (path, init = {}) => pg.evaluate(async ([p, i]) => { const r = await fetch(p, { method: i.method || "GET", headers: { "content-type": "application/json" }, body: i.data ? JSON.stringify(i.data) : undefined }); let body = null; try { body = await r.json(); } catch { /* empty */ } return { status: r.status, body }; }, [path, init]);
  const api = apiFrom(page);
  try {
    await step("landing renders", async () => { await page.goto(base); await page.getByRole("heading", { level: 1 }).waitFor(); });
    await step("pricing renders", async () => { await page.goto(`${base}/pricing`); await page.getByText("See what Pro saves you before you pay").waitFor(); await page.getByText("can't guarantee what you will save").waitFor(); });
    await step("login offers a way back in", async () => { await page.goto(`${base}/login`); const l = page.getByTestId("login-recovery").getByRole("link", { name: /forgot your password/i }); await l.waitFor(); if ((await l.getAttribute("href")) !== "/forgot-password") throw new Error("no recovery link"); });
    await step("forgot-password gives the same answer for any email", async () => { await page.goto(`${base}/forgot-password`); await page.getByLabel(/email/i).fill("nobody-here@example.com"); await page.getByRole("button", { name: /reset link/i }).click(); await page.getByTestId("forgot-sent").waitFor(); const t = await page.getByTestId("forgot-sent").innerText(); if (!/If that email has an account/.test(t)) throw new Error(t); });
    await step("reset page rejects a bad link", async () => { await page.goto(`${base}/reset-password?token=${"x".repeat(43)}`); await page.getByLabel(/new password/i).fill("Newpass12345"); await page.getByRole("button", { name: /save new password/i }).click(); await page.getByText(/invalid or has expired/i).waitFor(); });
    await step("signup explains the 28-day trial", async () => { await page.goto(`${base}/signup`); const t = await page.getByTestId("signup-trial-note").innerText(); if (!/28 days/.test(t) || !/no card/i.test(t)) throw new Error(t); });
    // ---- Try it first: a visitor builds a plan with no account, then signs up and keeps it all. ----
    const gctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const gpage = await gctx.newPage();
    gpage.on("pageerror", (e) => console.log("  [guest pageerror]", e.message));
    const gapi = apiFrom(gpage);
    const guestEmail = `guest+${stamp}@example.com`;
    await step("guest: the landing page offers a no-signup trial", async () => {
      await gpage.goto(base);
      await gpage.getByTestId("try-it").first().click();
      await gpage.waitForURL(/\/onboarding/, { timeout: 60000 });
      await gpage.getByText(/Trying it free: nothing is saved until you create an account/).waitFor();
    });
    await step("guest: setup runs without an account", async () => {
      const zip = gpage.getByPlaceholder("60614"); if (!(await zip.inputValue())) await zip.fill("60614");
      await gpage.getByRole("button", { name: /continue/i }).click();
      await gpage.getByText("Who are we feeding").waitFor({ timeout: 90000 });
      await gpage.getByRole("button", { name: /continue/i }).click();
      await gpage.getByText("Weekly grocery budget").waitFor();
      await gpage.getByRole("button", { name: /continue/i }).click();
      await gpage.getByText("Diet and allergies").waitFor();
      await gpage.getByRole("button", { name: /continue/i }).click();
      await gpage.getByText("Cooking preferences").waitFor();
      await gpage.getByRole("button", { name: /continue/i }).click();
      await gpage.getByText("Macro targets").waitFor();
      await gpage.getByRole("button", { name: /continue/i }).click();
      await gpage.getByText("already in your pantry").waitFor();
      await gpage.getByRole("button", { name: "Olive oil" }).click();
      await gpage.getByRole("button", { name: /show me this week/i }).click();
      await gpage.waitForURL(/\/app/, { timeout: 60000 });
      await gpage.getByText("Best deal per product").waitFor();
    });
    await step("guest: a banner says nothing is saved, and account-only pages are locked", async () => {
      await gpage.getByTestId("guest-banner").waitFor();
      if (!/free for 28 days/.test(await gpage.getByTestId("guest-banner").innerText())) throw new Error("banner does not mention the 28-day trial");
      if (await gpage.locator('[data-testid="trial-badge"]:visible').count()) throw new Error("a guest has no trial clock");
      if (await gpage.getByRole("link", { name: /^Receipts$/ }).count()) throw new Error("Receipts should not be offered to a guest");
      for (const p of ["/app/receipts", "/app/household"]) { await gpage.goto(`${base}${p}`); await gpage.getByTestId("guest-wall").waitFor(); }
      await gpage.goto(`${base}/app/settings`);
      await gpage.getByText("Trying GroceryGetter: nothing here is saved to an account yet.").waitFor();
      if (await gpage.getByText("Delete account").count()) throw new Error("a guest should not see account deletion");
    });
    await step("guest: saving and sharing are refused with a sign-up prompt", async () => {
      for (const [path, data] of [["/api/receipts", {}], ["/api/billing/checkout", {}], ["/api/cart/instacart", { listId: "x" }], ["/api/list/complete", { listId: "x" }], ["/api/household/invite", {}], ["/api/account/password", { current: "a", next: "b" }]]) {
        const r = await gapi(path, { method: "POST", data });
        if (r.status !== 403 || r.body?.code !== "guest" || r.body?.signup !== "/signup" || !/Create a free account to/.test(r.body?.error ?? "")) throw new Error(`${path}: ${JSON.stringify(r)}`);
      }
    });
    await step("guest: plan, shopping list and pantry work like a member's", async () => {
      await gpage.goto(`${base}/app/plan`);
      await gpage.getByRole("button", { name: /generate my plan/i }).click();
      await gpage.getByText("Why this plan").waitFor({ timeout: 120000 });
      const meals = await gpage.getByRole("button", { name: /swap/i }).count();
      if (meals !== 21) throw new Error(`expected 21 meals, got ${meals}`);
      await gpage.goto(`${base}/app/list`);
      await gpage.getByText(/left · live/).waitFor({ timeout: 30000 });
      await gpage.goto(`${base}/app/pantry`);
      await gpage.getByText("Olive oil").first().waitFor();
    });
    await step("guest: a guest cannot make us scan another ZIP on demand", async () => {
      const r = await gapi("/api/deals?zip=10001&refresh=1");
      if (r.status !== 200) throw new Error(`deals: ${r.status}`);
      const prof = await gapi("/api/profile");
      if (prof.body.profile.zip !== "60614") throw new Error("profile ZIP changed");
    });
    await step("guest: signing up keeps the pantry, plan and list and starts the trial", async () => {
      await gpage.goto(`${base}/app`);
      await gpage.getByTestId("guest-signup").click();
      await gpage.waitForURL(/\/signup/);
      if (!/pantry, meal plan and shopping list come with you/.test(await gpage.getByTestId("signup-lede").innerText())) throw new Error("signup page does not tell a guest their work is kept");
      if (await gpage.getByLabel(/zip/i).count()) throw new Error("a guest was asked for a ZIP they already gave");
      await gpage.getByLabel(/name/i).fill("Guest Converted");
      await gpage.getByLabel(/email/i).fill(guestEmail);
      await gpage.getByLabel(/password/i).fill(password);
      await gpage.getByRole("button", { name: /create my account/i }).click();
      await gpage.waitForURL(/\/app(\?|$)/, { timeout: 60000 });
      const badge = gpage.locator('[data-testid="trial-badge"]:visible'); await badge.waitFor();
      if (!/28 days left/.test(await badge.textContent())) throw new Error(`trial badge says: ${await badge.textContent()}`);
      if (await gpage.getByTestId("guest-banner").count()) throw new Error("the guest banner is still showing");
      await gpage.goto(`${base}/app/plan`);
      await gpage.getByText("Why this plan").waitFor({ timeout: 30000 });
      await gpage.goto(`${base}/app/pantry`); await gpage.getByText("Olive oil").first().waitFor();
      await gpage.goto(`${base}/app/receipts`); await gpage.getByText("Snap your receipt").waitFor();
      if (await gpage.getByTestId("guest-wall").count()) throw new Error("receipts still locked after signing up");
      const me = await gapi("/api/profile");
      if (me.body.user.email !== guestEmail || me.body.profile.onboarded !== true) throw new Error(JSON.stringify(me.body));
    });
    await step("guest: the new account signs in, and a guest session is not a login", async () => {
      const fresh = await browser.newContext(); const fp = await fresh.newPage();
      await fp.goto(`${base}/login`);
      await fp.getByLabel(/email/i).fill(guestEmail); await fp.getByLabel(/password/i).fill(password);
      await fp.getByRole("button", { name: /sign in/i }).click();
      await fp.waitForURL(/\/app/, { timeout: 60000 });
      await fresh.close();
      const anon = await browser.newContext(); const ap = await anon.newPage();
      const r = await ap.goto(`${base}/app`); // a visitor with no session still hits the login wall
      if (!/\/login/.test(ap.url())) throw new Error(`anonymous visitor reached ${ap.url()} (${r?.status()})`);
      await anon.close();
    });
    await gctx.close();

    await step("signup", async () => {
      await page.goto(`${base}/signup`);
      await page.getByLabel(/name/i).fill("Smoke Tester");
      await page.getByLabel(/email/i).fill(email);
      await page.getByLabel(/password/i).fill(password);
      const zip = page.getByLabel(/zip/i); if (await zip.count()) await zip.fill("60614");
      await page.getByRole("button", { name: /create|sign up|start/i }).click();
      await page.waitForURL(/\/onboarding/, { timeout: 60000 });
    });
    await step("onboarding wizard", async () => {
      const zip = page.getByPlaceholder("60614"); if (!(await zip.inputValue())) await zip.fill("60614");
      await page.getByRole("button", { name: /continue/i }).click();
      await page.getByText("Who are we feeding").waitFor({ timeout: 90000 });
      await page.getByRole("button", { name: /continue/i }).click();
      await page.getByText("Weekly grocery budget").waitFor();
      await page.getByRole("button", { name: /continue/i }).click();
      await page.getByText("Diet and allergies").waitFor();
      await page.getByRole("button", { name: /continue/i }).click();
      await page.getByText("Cooking preferences").waitFor();
      await page.getByRole("button", { name: /continue/i }).click();
      await page.getByText("Macro targets").waitFor();
      await page.getByRole("button", { name: /continue/i }).click();
      await page.getByText("already in your pantry").waitFor();
      await page.getByRole("button", { name: "Olive oil" }).click();
      await page.getByRole("button", { name: /show me this week/i }).click();
      await page.waitForURL(/\/app/, { timeout: 60000 });
    });
    await step("dashboard shows deals", async () => { await page.getByText("Best deal per product").waitFor(); const n = await page.locator("article").count(); if (n < 3) throw new Error(`only ${n} deal cards`); });
    await step("deals page filters + vote + add to list", async () => {
      await page.goto(`${base}/app/deals`);
      await page.locator("article").first().waitFor({ timeout: 30000 });
      await page.getByPlaceholder(/search/i).fill("chicken");
      await page.waitForTimeout(800);
      const first = page.locator("article").first();
      await first.getByTitle("Verified in store").click();
      await page.waitForTimeout(400);
      await first.getByRole("button", { name: /add to list/i }).click();
      await first.getByText("Added").waitFor();
    });
    await step("pantry page", async () => { await page.goto(`${base}/app/pantry`); await page.getByText("Olive oil").first().waitFor(); });
    await step("new accounts get 4 weeks of Pro free", async () => {
      await page.goto(`${base}/app/plan`);
      await page.getByRole("button", { name: /generate my plan/i }).waitFor({ timeout: 30000 });
      const badge = page.locator('[data-testid="trial-badge"]:visible');
      await badge.waitFor();
      if (!/28 days left/.test(await badge.textContent())) throw new Error(`trial badge says: ${await badge.textContent()}`);
      await page.goto(`${base}/app/settings`);
      await page.getByText(/free trial: 28 days left/).waitFor();
      await page.getByRole("button", { name: /keep pro after the trial/i }).waitFor();
    });
    if (!external) await step("plan is gated once the trial ends", async () => {
      // Fast-forward: end this account's trial directly in the local test database.
      const db = createRequire(import.meta.url)("@libsql/client").createClient({ url: "file:./data/e2e.db" });
      await db.execute({ sql: "update users set trial_ends_at = ? where email = ?", args: [Date.now() - 60000, email] });
      db.close();
      await page.goto(`${base}/app/plan`);
      await page.getByText("Your free trial has ended").waitFor();
      if (await page.locator('[data-testid="trial-badge"]:visible').count()) throw new Error("trial badge still showing after the trial ended");
      const r = await api("/api/plan", { method: "POST", data: { useAi: false } });
      if (r.status !== 402) throw new Error(`expected 402 after the trial, got ${r.status}`);
    });
    await step("sandbox upgrade to Pro", async () => { const r = await api("/api/billing/checkout", { method: "POST" }); if (r.status !== 200 || !r.body?.sandbox) throw new Error(JSON.stringify(r)); });
    await step("generate meal plan", async () => {
      await page.goto(`${base}/app/plan`);
      await page.getByRole("button", { name: /generate my plan/i }).click();
      await page.getByText("Why this plan").waitFor({ timeout: 120000 });
      const cards = await page.getByRole("button", { name: /swap/i }).count();
      if (cards !== 21) throw new Error(`expected 21 meals, got ${cards}`);
    });
    await step("swap a meal", async () => { const before = await page.locator("h1").textContent(); await page.getByRole("button", { name: /swap/i }).first().click(); await page.waitForTimeout(1500); if (!before) throw new Error("no heading"); });
    await step("recipe modal", async () => { await page.locator(".card button.text-left").first().click(); await page.getByRole("dialog").getByText("Ingredients").waitFor({ timeout: 15000 }); await page.keyboard.press("Escape"); });
    await step("leftovers night skips one dinner", async () => {
      await page.getByRole("switch", { name: /leftovers night/i }).click();
      await page.getByText(/Regenerate to apply/).waitFor({ timeout: 15000 });
      await page.getByRole("button", { name: /regenerate/i }).click();
      await page.getByText("Nothing planned or bought. Eat up what's in the fridge.").waitFor({ timeout: 120000 });
      await page.waitForFunction(() => document.querySelectorAll("button[title='Swap for the next-best deal meal']").length === 20, null, { timeout: 30000 });
      const prof = await api("/api/profile");
      if (prof.body?.profile && prof.body.profile.leftoverNight !== true) throw new Error("leftoverNight not saved to profile");
    });
    await step("portions: bigger plates toward the calorie goal persist", async () => {
      const gen = await api("/api/plan", { method: "POST", data: { useAi: false, overrides: { budgetCents: 20000, householdSize: 2 } } });
      if (gen.status !== 200 || gen.body.summary.overBudget) throw new Error(`plan failed: ${JSON.stringify(gen.body)}`);
      const r = await api("/api/plan");
      const slots = r.body.plan?.slots ?? [];
      if (!slots.length) throw new Error("no plan slots");
      const portions = slots.map((x) => x.servings / 2);
      if (portions.some((p) => p < 1 || p > 1.5 || !Number.isInteger(p * 4))) throw new Error(`bad portions ${portions}`);
      if (!slots.some((x) => !Number.isInteger(x.servings))) throw new Error(`no fractional servings survived the database: ${slots.map((x) => x.servings)}`);
      await page.goto(`${base}/app/plan`);
      await page.getByText(/^\d[¼½¾]?× plate$/).first().waitFor({ timeout: 30000 });
      await page.getByText(/kcal · \d+g protein per plate$/).first().waitFor();
      if (process.env.E2E_SHOTS) {
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/plan-desk.png`, fullPage: false });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByText(/^\d[¼½¾]?× plate$/).first().scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/plan-phone.png` });
        await page.setViewportSize({ width: 1280, height: 900 });
      }
    });
    await step("weekend specials: a steak or roast on the weekend, switchable in settings", async () => {
      const isWeekendDinner = (x) => x.mealType === "dinner" && (x.dayIndex === 0 || x.dayIndex === 6);
      const gen = await api("/api/plan", { method: "POST", data: { useAi: false, overrides: { budgetCents: 20000, householdSize: 2, leftoverNight: false } } });
      if (gen.status !== 200) throw new Error(`plan failed: ${JSON.stringify(gen.body)}`);
      const { body: { plan } } = await api("/api/plan");
      const special = plan.slots.find((x) => isWeekendDinner(x) && x.recipe.dietTags.includes("special"));
      if (!special) throw new Error(`no weekend special: ${plan.slots.filter((x) => x.mealType === "dinner").map((x) => x.recipe.id)}`);
      const limit = plan.plan.constraints.maxPrepMinutes;
      const active = (rec) => (rec.dietTags.includes("slow_cooker") ? rec.prepMinutes : rec.prepMinutes + rec.cookMinutes);
      const slowWeekday = plan.slots.find((x) => !isWeekendDinner(x) && active(x.recipe) > limit);
      if (slowWeekday) throw new Error(`weekday meal over ${limit} min: ${slowWeekday.recipe.id}`);
      await page.goto(`${base}/app/plan`);
      await page.getByTestId("weekend-special").first().waitFor({ timeout: 30000 });
      // Switch it off in settings: the next plan keeps every dinner inside the time limit.
      await page.goto(`${base}/app/settings`);
      const toggle = page.getByRole("switch", { name: /weekend specials/i });
      if ((await toggle.getAttribute("aria-checked")) !== "true") throw new Error("weekend specials should default on");
      await toggle.click();
      await toggle.locator("xpath=ancestor::*[contains(concat(' ', @class, ' '), ' card ')][1]").getByRole("button", { name: /^save$/i }).click();
      await page.waitForFunction(async () => (await (await fetch("/api/profile")).json()).profile.weekendSpecials === false, null, { timeout: 15000 });
      await api("/api/plan", { method: "POST", data: { useAi: false, overrides: { budgetCents: 20000, householdSize: 2, leftoverNight: false } } });
      const off = (await api("/api/plan")).body.plan;
      const long = off.slots.find((x) => active(x.recipe) > limit);
      if (long) throw new Error(`specials off but ${long.recipe.id} runs ${active(long.recipe)} min`);
      const back = await api("/api/profile", { method: "PUT", data: { weekendSpecials: true } });
      if (back.body.profile.weekendSpecials !== true) throw new Error("could not turn weekend specials back on");
    });
    let listId;
    await step("shopping list: grouped, check off, live version", async () => {
      await page.goto(`${base}/app/list`);
      await page.getByText(/left · live/).waitFor({ timeout: 30000 });
      const r = await api("/api/list"); listId = r.body.list.id;
      if (!r.body.items.length) throw new Error("empty list");
      const v0 = r.body.version;
      await page.getByLabel("Check", { exact: true }).first().click();
      await page.waitForTimeout(800);
      const r2 = await api("/api/list"); if (r2.body.version <= v0) throw new Error("version did not bump");
      const since = await api(`/api/list?since=${r2.body.version}`); if (!since.body.unchanged) throw new Error("since polling broken");
    });
    await step("cart handoff links", async () => { for (const p of ["instacart", "walmart"]) { const r = await api(`/api/cart/${p}`, { method: "POST", data: { listId } }); if (r.status !== 200 || !r.body.url) throw new Error(`${p}: ${JSON.stringify(r)}`); } });
    await step("household invite + rename", async () => { await page.goto(`${base}/app/household`); await page.getByText("Invite someone").waitFor(); const r = await api("/api/household/rename", { method: "POST", data: { name: "Smoke House" } }); if (r.status !== 200) throw new Error(JSON.stringify(r)); });
    await step("settings saves", async () => { const r = await api("/api/profile", { method: "PUT", data: { weeklyBudgetCents: 9000 } }); if (r.body.profile.weeklyBudgetCents !== 9000) throw new Error("profile not saved"); await page.goto(`${base}/app/settings`); await page.getByText("Stores near you").waitFor(); });
    await step("fish allergy: one tap in settings saves it and clears fish from this week's plan", async () => {
      // Put a fish dinner on the plan first, so there is something for the allergy to remove.
      const before = await api("/api/plan");
      const slot = before.body.plan.slots.find((s) => s.mealType === "dinner");
      for (const recipeId of ["baked_cod_potatoes", "fish_and_chips", "shrimp_tacos", "salmon_rice_bowls", "fish_tacos_baked"]) {
        const r = await api(`/api/plan/slots/${slot.id}`, { method: "POST", data: { recipeId } });
        if (r.body.plan.slots.some((s) => !s.recipe.dietTags.includes("fish_free"))) break;
      }
      if (!(await api("/api/plan")).body.plan.slots.some((s) => !s.recipe.dietTags.includes("fish_free"))) throw new Error("could not put a fish dinner on the plan to start from");
      await page.goto(`${base}/app/settings`);
      const chip = page.getByRole("button", { name: "Fish / shellfish" });
      if ((await chip.getAttribute("aria-pressed")) === "true") throw new Error("fish already ticked");
      await chip.click();
      await page.getByText(/Allergies saved|updated for your allergies/).waitFor({ timeout: 30000 });
      const prof = await api("/api/profile");
      if (!prof.body.profile.allergens.includes("fish")) throw new Error("allergy not saved without pressing Save");
      const after = await api("/api/plan");
      const fishy = after.body.plan.slots.filter((s) => !s.recipe.dietTags.includes("fish_free")).map((s) => s.recipe.name);
      if (fishy.length) throw new Error(`fish still on the plan: ${fishy.join(", ")}`);
      await chip.click();
      await page.getByText("Allergies saved").waitFor({ timeout: 30000 });
    });
    await step("themes: pick in settings, persists, header toggle cycles", async () => {
      const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
      await page.goto(`${base}/app/settings`);
      await page.locator('[data-theme-choice="dark"]').click();
      if ((await theme()) !== "dark") throw new Error("dark not applied");
      await page.reload();
      if ((await theme()) !== "dark") throw new Error("dark did not persist across reload");
      if ((await page.locator('[data-theme-choice="dark"]').getAttribute("aria-checked")) !== "true") throw new Error("picker does not show dark");
      // Dark really changes the page: body background is no longer the light cream.
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      if (bg === "rgb(250, 248, 242)") throw new Error("dark theme did not change colors");
      await page.locator('[data-testid="theme-toggle"]:visible').first().click();
      if ((await theme()) !== "emerald") throw new Error(`toggle went to ${await theme()}, expected emerald`);
      if (process.env.E2E_SHOTS) {
        for (const t of ["light", "dark", "emerald"]) {
          await page.evaluate((v) => { localStorage.setItem("gg-theme", v); }, t);
          for (const [name, path] of [["settings", "/app/settings"], ["plan", "/app/plan"], ["list", "/app/list"], ["deals", "/app/deals"], ["landing", "/"]]) {
            await page.goto(`${base}${path}`); await page.waitForLoadState("networkidle");
            await page.screenshot({ path: `${process.env.E2E_SHOTS}/theme-${t}-${name}.png` });
          }
        }
      }
      await page.evaluate(() => { localStorage.setItem("gg-theme", "light"); });
      await page.reload();
      if ((await theme()) !== "light") throw new Error("could not switch back to light");
    });
    await step("profile: rename + photo upload", async () => {
      await page.goto(`${base}/app/settings`);
      await page.locator("#profile-name").fill("Kevin  Tester ");
      await page.getByRole("button", { name: /save name/i }).click();
      await page.getByText("Name updated").waitFor({ timeout: 15000 });
      if ((await page.locator("#profile-name").inputValue()) !== "Kevin Tester") throw new Error("name not cleaned");
      // A real 64x48 PNG drawn in the page, so the device-side resize path is exercised end to end.
      const png = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 64; c.height = 48; const x = c.getContext("2d"); x.fillStyle = "#2f8f4e"; x.fillRect(0, 0, 64, 48); return c.toDataURL("image/png").split(",")[1]; });
      await page.getByTestId("avatar-input").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
      await page.getByText("Photo updated").waitFor({ timeout: 15000 });
      const src = await page.locator('img[alt="Kevin Tester"]').first().getAttribute("src");
      if (!src || !src.startsWith("/api/avatar/")) throw new Error(`no avatar img (${src})`);
      const img = await page.evaluate(async (u) => { const r = await fetch(u); return { status: r.status, type: r.headers.get("content-type"), bytes: (await r.arrayBuffer()).byteLength }; }, src);
      if (img.status !== 200 || img.type !== "image/jpeg" || img.bytes < 200) throw new Error(`avatar fetch ${JSON.stringify(img)}`);
      const anon = await browser.newContext(); const p2 = await anon.newPage(); const r = await p2.goto(`${base}${src}`); if (r?.status() === 200) throw new Error("avatar visible without signing in"); await anon.close();
    });
    await step("store card: add, show barcode, list prep, remove", async () => {
      const list = await api("/api/list");
      if (!Array.isArray(list.body.stores)) throw new Error("list has no store hints");
      const chainSlug = list.body.stores.find((s) => s.program)?.chainSlug ?? "jewel_osco";
      await page.goto(`${base}/app/settings`);
      await page.getByLabel("Store", { exact: true }).selectOption(chainSlug);
      await page.getByLabel("Card number or phone").fill("4 1234 5678-90");
      await page.getByRole("button", { name: /add card/i }).click();
      await page.getByText(/ending 7890/).waitFor({ timeout: 15000 });
      await page.getByRole("button", { name: /show card/i }).first().click();
      await page.getByRole("dialog").locator("svg rect").first().waitFor({ timeout: 15000 });
      await page.getByRole("dialog").getByText("41234567890").first().waitFor();
      await page.keyboard.press("Escape");
      const cards = await api("/api/loyalty");
      if (JSON.stringify(cards.body).includes("41234567890")) throw new Error("card list leaks the full number");
      const after = await api("/api/list");
      const hint = after.body.stores.find((s) => s.chainSlug === chainSlug);
      if (hint && (!hint.card || hint.card.last4 !== "7890")) throw new Error("list does not show the saved card");
      const del = await api(`/api/loyalty/${cards.body.cards[0].id}`, { method: "DELETE" });
      if (del.status !== 200) throw new Error("delete failed");
    });
    let shareUrl;
    await step("complete trip → share card", async () => {
      await page.goto(`${base}/app/list`);
      await page.getByRole("button", { name: /finish trip/i }).click();
      await page.getByPlaceholder("71.58").fill("64.20");
      await page.getByRole("button", { name: /complete trip/i }).click();
      await page.waitForURL(/\/share\//, { timeout: 30000 });
      shareUrl = page.url();
      await page.getByText("RECEIPT FLEX").waitFor();
      const receipt = page.getByRole("article", { name: "Receipt" });
      await receipt.getByText("TOTAL", { exact: true }).waitFor();
      await receipt.getByText(/^YOU SAVED \(\d+%\)$/).waitFor();
      await page.getByText(/\$64\.20/).first().waitFor();
    });
    await step("share image renders PNG", async () => { const u = new URL(shareUrl); const r = await ctx.request.get(`${base}/api/share/${u.pathname.split("/")[2]}/image`); if (r.status() !== 200 || !r.headers()["content-type"].includes("image/png")) throw new Error(`status ${r.status()}`); if ((await r.body()).length < 10000) throw new Error("png too small"); });
    await step("share page is public", async () => { const anon = await browser.newContext(); const p2 = await anon.newPage(); await p2.goto(shareUrl.split("?")[0]); await p2.getByText("Want the same list").waitFor(); await anon.close(); });
    await step("receipt scan: upload e-receipt, check result, verify finished trip", async () => {
      const d = new Date(); const date = `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}/${d.getFullYear()}`;
      const pdf = receiptPdf(["KROGER", "1234 MAIN ST", "DALLAS, TX 75201", "KRO WHOLE MILK GAL 3.49 B", "SC KROGER SAVINGS 0.50-", "LG EGGS 12CT 2.79 B", "BANANAS 1.29 F", "SUBTOTAL 7.57", "TAX 0.00", "BALANCE DUE 7.57", "TOTAL SAVINGS 0.50", `${date} 10:01`]);
      await page.goto(`${base}/app/receipts`);
      await page.getByTestId("receipt-upload").first().setInputFiles({ name: "kroger-ereceipt.pdf", mimeType: "application/pdf", buffer: pdf });
      await page.waitForURL(/\/app\/receipts\/[^/]+$/, { timeout: 45000 });
      const saved = (await page.getByTestId("receipt-saved").textContent()) || "";
      const m = saved.match(/^(~?)\$(\d+\.\d\d)$/); // printed $0.50 off, plus any list-based saving ("~" when it is an estimate)
      if (!m || Number(m[2]) < 0.5) throw new Error(`saved shows "${saved}"`);
      await page.getByText(/\$7\.57/).first().waitFor();
      await page.getByRole("button", { name: /add to my finished trip/i }).click();
      await page.waitForURL(/\/share\//, { timeout: 30000 });
      await page.getByTestId("receipt-verified").waitFor();
      await page.getByText(/\$7\.57/).first().waitFor();
      const list = await api("/api/receipts"); if (list.status !== 200 || !list.body.receipts?.length) throw new Error(JSON.stringify(list).slice(0, 200));
    });
    await step("admin console (separate admin account)", async () => {
      await page.goto(`${base}/admin`); if (page.url().includes("/admin")) throw new Error("non-admin reached /admin");
      const adminCtx = await browser.newContext(); const p2 = await adminCtx.newPage();
      await p2.goto(`${base}/signup`); await p2.getByLabel(/name/i).fill("Ops Admin"); await p2.getByLabel(/email/i).fill(adminEmail); await p2.getByLabel(/password/i).fill(password); await p2.getByLabel(/zip/i).fill("60614");
      await p2.getByRole("button", { name: /create/i }).click(); await p2.waitForURL(/\/onboarding/);
      await p2.goto(`${base}/admin`); await p2.getByText("Operations").waitFor(); await p2.getByText("CPG sponsorships").waitFor();
      const sp = await apiFrom(p2)("/api/admin/sponsorships", { method: "POST", data: { sponsorName: "X Foods", brand: "BrandX", canonicalId: "chicken_breast", boostWeight: 0.15, maxPricePremiumPct: 0.05, cpmCents: 800, startsAt: Date.now() - 1000, endsAt: Date.now() + 86400000, active: true } });
      if (sp.status !== 200) throw new Error(`sponsorship create ${sp.status}`);
      await adminCtx.close();
    });
    await step("cron endpoints reject without secret", async () => { const r = await ctx.request.get(`${base}/api/cron/housekeeping`); if (r.status() !== 401 && r.status() !== 403) throw new Error(`status ${r.status()}`); });
    await step("logout + login", async () => { await api("/api/auth/logout", { method: "POST" }); await page.goto(`${base}/login`); await page.getByLabel(/email/i).fill(email); await page.getByLabel(/password/i).fill(password); await page.getByRole("button", { name: /sign in|log in/i }).click(); await page.waitForURL(/\/app/); });
    await page.screenshot({ path: "data/e2e-dashboard.png", fullPage: true });
    console.log(`\nAll ${steps.length} smoke steps passed.`);
  } finally {
    await browser.close();
    if (server) stopServer();
  }
}
function stopServer() { try { process.kill(-server.pid, "SIGTERM"); } catch { server.kill("SIGTERM"); } }
main().catch((e) => { console.error(e); if (server) stopServer(); process.exit(1); });
