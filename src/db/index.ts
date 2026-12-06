import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { mkdirSync } from "node:fs";
import path from "node:path";
import * as schema from "./schema";
import { env } from "@/lib/env";

export type DB = LibSQLDatabase<typeof schema>;

type G = typeof globalThis & { __gg_db?: { client: Client; db: DB; ready: Promise<void> } };
const g = globalThis as G;

function createDb() {
  const url = env.databaseUrl;
  if (url.startsWith("file:")) {
    const file = url.slice("file:".length);
    mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  const client = createClient({ url, authToken: env.tursoAuthToken });
  const db = drizzle({ client, schema });
  const ready = (async () => {
    if (url.startsWith("file:")) {
      await client.execute("PRAGMA journal_mode = WAL");
      await client.execute("PRAGMA foreign_keys = ON");
      await client.execute("PRAGMA busy_timeout = 5000");
    }
    if (process.env.SKIP_AUTO_MIGRATE !== "1") {
      await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    }
    const { ensureSeeded } = await import("./seed");
    await ensureSeeded(db);
  })();
  return { client, db, ready };
}

/** Returns the shared DB handle once migrations + base seed have been applied. */
export async function getDb(): Promise<DB> {
  if (!g.__gg_db) g.__gg_db = createDb();
  await g.__gg_db.ready;
  return g.__gg_db.db;
}

export { schema };
