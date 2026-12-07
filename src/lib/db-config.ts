/**
 * Resolves the libSQL connection settings from the environment.
 *
 * Accepts the names this app documents (DATABASE_URL / TURSO_AUTH_TOKEN) and the names the
 * Turso integration on the Vercel Marketplace injects (TURSO_DATABASE_URL, optionally behind a
 * custom prefix such as STORAGE_TURSO_DATABASE_URL). Kept free of path aliases so drizzle.config
 * and the CLI scripts can import it too.
 */
export type DbConfig = { url: string; authToken: string | undefined; source: string };

const LOCAL_DEFAULT = "file:./data/grocerygetter.db";
const URL_KEYS = ["DATABASE_URL", "TURSO_DATABASE_URL", "TURSO_URL", "LIBSQL_URL", "LIBSQL_DATABASE_URL"];
const TOKEN_KEYS = ["TURSO_AUTH_TOKEN", "DATABASE_AUTH_TOKEN", "TURSO_DATABASE_AUTH_TOKEN", "LIBSQL_AUTH_TOKEN"];

const isLibsql = (v: string) => /^(libsql|https?|wss?):\/\//i.test(v) || v.startsWith("file:");
const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "");

export function resolveDbConfig(e: Record<string, string | undefined> = process.env): DbConfig {
  let url = "";
  let source = "";
  for (const k of URL_KEYS) {
    const v = clean(e[k]);
    if (v && isLibsql(v)) { url = v; source = k; break; }
  }
  // Prefixed integration variables, e.g. STORAGE_TURSO_DATABASE_URL.
  if (!url) {
    for (const [k, raw] of Object.entries(e)) {
      const v = clean(raw);
      if (/(TURSO|LIBSQL)[A-Z_]*_URL$/.test(k) && v && isLibsql(v)) { url = v; source = k; break; }
    }
  }

  let authToken = "";
  const prefix = source && !URL_KEYS.includes(source) ? source.replace(/(TURSO|LIBSQL)[A-Z_]*_URL$/, "") : "";
  const tokenKeys = [...(prefix ? TOKEN_KEYS.map((t) => prefix + t) : []), ...TOKEN_KEYS];
  for (const k of tokenKeys) {
    const v = clean(e[k]);
    if (v) { authToken = v; break; }
  }
  if (!authToken) {
    for (const [k, raw] of Object.entries(e)) {
      const v = clean(raw);
      if (/(TURSO|LIBSQL)[A-Z_]*AUTH_TOKEN$/.test(k) && v) { authToken = v; break; }
    }
  }

  if (!url) {
    if (e.VERCEL) {
      throw new Error(
        "No database configured. Connect a Turso database to this Vercel project (Storage tab) or set DATABASE_URL=libsql://<db>.turso.io and TURSO_AUTH_TOKEN, then redeploy.",
      );
    }
    return { url: LOCAL_DEFAULT, authToken: undefined, source: "default" };
  }
  if (url.startsWith("file:") && e.VERCEL) {
    throw new Error(`${source} points at a local SQLite file, which Vercel cannot write. Use a Turso libsql:// URL.`);
  }
  return { url, authToken: authToken || undefined, source };
}
