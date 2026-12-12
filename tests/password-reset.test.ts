import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(tmpdir(), "gg-reset-"));
process.env.DATABASE_URL = `file:${path.join(dir, "test.db")}`;

const { getDb, schema } = await import("@/db");
const { signup, login, UserError } = await import("@/lib/services/users");
const reset = await import("@/lib/services/password-reset");
const { passwordResetEmail } = await import("@/lib/email/templates");
const { eq } = await import("drizzle-orm");

const OLD = "correct horse battery 9";
const NEW = "a brand new passphrase 7";
let n = 0;
const mk = async () => signup({ email: `reset${++n}@example.com`, password: OLD, name: "Reset Tester", zip: "60614" });
const T0 = Date.now();

describe("self-service password reset", () => {
  it("lets the owner choose a new password with an emailed link; the old password stops working", async () => {
    const u = await mk();
    const token = (await reset.issueResetToken(u.id, T0))!;
    expect(token).toBeTruthy();
    await reset.resetPassword(token, NEW, T0 + 1000);
    await expect(login(u.email, OLD)).rejects.toBeInstanceOf(UserError);
    expect((await login(u.email, NEW)).id).toBe(u.id);
  });

  it("stores only a hash of the token, never the token", async () => {
    const u = await mk();
    const token = (await reset.issueResetToken(u.id, T0))!;
    const db = await getDb();
    const rows = await db.select().from(schema.passwordResets).where(eq(schema.passwordResets.userId, u.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(reset.hashResetToken(token));
    expect(JSON.stringify(rows[0])).not.toContain(token);
  });

  it("works once", async () => {
    const u = await mk();
    const token = (await reset.issueResetToken(u.id, T0))!;
    await reset.resetPassword(token, NEW, T0 + 1000);
    await expect(reset.resetPassword(token, "yet another passphrase 3", T0 + 2000)).rejects.toThrow(reset.INVALID_LINK);
    expect((await login(u.email, NEW)).id).toBe(u.id);
  });

  it("expires after an hour", async () => {
    const u = await mk();
    const token = (await reset.issueResetToken(u.id, T0))!;
    await expect(reset.resetPassword(token, NEW, T0 + reset.RESET_TTL_MS + 1)).rejects.toThrow(reset.INVALID_LINK);
    expect((await login(u.email, OLD)).id).toBe(u.id); // nothing changed
  });

  it("rejects a weak password without spending the link", async () => {
    const u = await mk();
    const token = (await reset.issueResetToken(u.id, T0))!;
    await expect(reset.resetPassword(token, "short", T0 + 1000)).rejects.toBeInstanceOf(UserError);
    await reset.resetPassword(token, NEW, T0 + 2000);
    expect((await login(u.email, NEW)).id).toBe(u.id);
  });

  it("rejects made-up and empty tokens", async () => {
    await expect(reset.resetPassword("", NEW)).rejects.toThrow(reset.INVALID_LINK);
    await expect(reset.resetPassword("x".repeat(43), NEW)).rejects.toThrow(reset.INVALID_LINK);
  });

  it("cancels older links when a newer one is issued, and when one is used", async () => {
    const u = await mk();
    const first = (await reset.issueResetToken(u.id, T0))!;
    const second = (await reset.issueResetToken(u.id, T0 + reset.RESET_MIN_GAP_MS + 1))!;
    await expect(reset.resetPassword(first, NEW, T0 + 70_000)).rejects.toThrow(reset.INVALID_LINK);
    const third = (await reset.issueResetToken(u.id, T0 + 2 * reset.RESET_MIN_GAP_MS + 2))!;
    await reset.resetPassword(third, NEW, T0 + 130_000);
    await expect(reset.resetPassword(second, "other passphrase here 5", T0 + 131_000)).rejects.toThrow(reset.INVALID_LINK);
  });

  it("throttles: one link a minute and five a day per account", async () => {
    const u = await mk();
    expect(await reset.issueResetToken(u.id, T0)).toBeTruthy();
    expect(await reset.issueResetToken(u.id, T0 + 5_000)).toBeNull();
    for (let i = 1; i < reset.RESET_MAX_PER_DAY; i++) expect(await reset.issueResetToken(u.id, T0 + i * 61_000)).toBeTruthy();
    expect(await reset.issueResetToken(u.id, T0 + reset.RESET_MAX_PER_DAY * 61_000)).toBeNull();
    // a day later it works again
    expect(await reset.issueResetToken(u.id, T0 + 25 * 60 * 60 * 1000)).toBeTruthy();
  });

  it("answers the same for unknown, malformed and real emails (no account enumeration)", async () => {
    const u = await mk();
    const real = await reset.requestPasswordReset(u.email);
    const unknown = await reset.requestPasswordReset("nobody-here@example.com");
    const junk = await reset.requestPasswordReset("not an email");
    expect(real.attempted).toBe(true);
    expect(unknown.attempted).toBe(false);
    expect(junk.attempted).toBe(false);
    const db = await getDb();
    const rows = await db.select().from(schema.passwordResets).where(eq(schema.passwordResets.userId, u.id));
    expect(rows).toHaveLength(1);
  });

  it("removes a user's reset rows when the user is deleted", async () => {
    const { deleteAccount } = await import("@/lib/services/users");
    const u = await mk();
    await reset.issueResetToken(u.id, T0);
    await deleteAccount(u.id);
    const db = await getDb();
    expect(await db.select().from(schema.passwordResets).where(eq(schema.passwordResets.userId, u.id))).toHaveLength(0);
  });

  it("builds an email with the link, the expiry, and an ignore-it line", () => {
    const e = passwordResetEmail({ to: "a@b.co", name: "Kim Lee", link: "https://example.com/reset-password?token=abc", minutes: 60 });
    expect(e.subject).toMatch(/reset/i);
    expect(e.text).toContain("https://example.com/reset-password?token=abc");
    expect(e.text).toMatch(/60 minutes/);
    expect(e.text).toMatch(/didn't ask/i);
    expect(e.html).toContain("Choose a new password");
  });
});
