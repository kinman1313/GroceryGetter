import { describe, expect, it } from "vitest";
import { resolveDbConfig } from "@/lib/db-config";

describe("resolveDbConfig", () => {
  it("defaults to the local SQLite file outside Vercel", () => {
    expect(resolveDbConfig({})).toMatchObject({ url: "file:./data/grocerygetter.db", authToken: undefined });
  });
  it("uses DATABASE_URL + TURSO_AUTH_TOKEN", () => {
    const c = resolveDbConfig({ DATABASE_URL: "libsql://a.turso.io", TURSO_AUTH_TOKEN: "t1" });
    expect(c).toMatchObject({ url: "libsql://a.turso.io", authToken: "t1", source: "DATABASE_URL" });
  });
  it("accepts the Turso integration's TURSO_DATABASE_URL", () => {
    const c = resolveDbConfig({ VERCEL: "1", TURSO_DATABASE_URL: "libsql://b.turso.io", TURSO_AUTH_TOKEN: "t2" });
    expect(c).toMatchObject({ url: "libsql://b.turso.io", authToken: "t2" });
  });
  it("accepts a custom integration prefix", () => {
    const c = resolveDbConfig({ VERCEL: "1", STORAGE_TURSO_DATABASE_URL: "libsql://c.turso.io", STORAGE_TURSO_AUTH_TOKEN: "t3" });
    expect(c).toMatchObject({ url: "libsql://c.turso.io", authToken: "t3" });
  });
  it("ignores a non-libsql DATABASE_URL (e.g. Postgres) in favour of Turso", () => {
    const c = resolveDbConfig({ DATABASE_URL: "postgres://x", TURSO_DATABASE_URL: "libsql://d.turso.io" });
    expect(c.url).toBe("libsql://d.turso.io");
  });
  it("prefers the Turso URL over a file: DATABASE_URL copied from .env.example", () => {
    const c = resolveDbConfig({ VERCEL: "1", DATABASE_URL: "file:./data/grocerygetter.db", TURSO_DATABASE_URL: "libsql://e.turso.io", TURSO_AUTH_TOKEN: "t5" });
    expect(c).toMatchObject({ url: "libsql://e.turso.io", authToken: "t5", source: "TURSO_DATABASE_URL" });
  });
  it("keeps a local file: DATABASE_URL outside Vercel", () => {
    expect(resolveDbConfig({ DATABASE_URL: "file:./data/e2e.db" }).url).toBe("file:./data/e2e.db");
  });
  it("fails clearly on Vercel when nothing is configured", () => {
    expect(() => resolveDbConfig({ VERCEL: "1" })).toThrow(/No database configured/);
  });
  it("refuses a file: URL on Vercel", () => {
    expect(() => resolveDbConfig({ VERCEL: "1", DATABASE_URL: "file:./x.db" })).toThrow(/cannot write/);
  });
});
