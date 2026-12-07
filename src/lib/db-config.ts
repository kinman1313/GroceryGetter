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

const isRemote = (v: string) => /^(libsql|https?|wss?):\/\//i.test(v);
const isFile = (v: string) => v.startsWith("file:");
const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "");
const PREFIXED_URL = /(TURSO|LIBSQL)[A-Z_]*_URL$/;

export function resolveDbConfig(e: Record<string, string | undefined> = process.env): DbConfig {
  // Candidate URL keys in priority order: documented names, then prefixed integration names.
  const keys = [...URL_KEYS, ...Object.keys(e).filter((k) => PREFIXED_URL.test(k) && !URL_KEYS.includes(k)).sort()];
  let url = "";
  let source = "";
  // A remote libSQL/Turso URL always wins over a local file path (e.g. a DATABASE_URL copied from .env.example).
  for (const k of keys) {
    const v = clean(e[k]);
    if (v && isRemote(v)) { url = v; source = k; break; }
  }
  let fileSource = "";
  if (!url) {
    for (const k of keys) {
      const v = clean(e[k]);
      if (v && isFile(v)) { url = v; source = k; fileSource = k; break; }
    }
  }

  let authToken = "";
  const prefix = source && !URL_KEYS.includes(source) ? source.replace(PREFIXED_URL, "") : "";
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
  if (fileSource && e.VERCEL) {
    throw new Error(
      `${fileSource} points at a local SQLite file, which Vercel cannot write. Set it to your Turso libsql:// URL (or connect Turso in the Storage tab) and redeploy.`,
    );
  }
  return { url, authToken: authToken || undefined, source };
}
