import "dotenv/config";
import { defineConfig } from "drizzle-kit";
import { resolveDbConfig } from "./src/lib/db-config";

const { url, authToken } = resolveDbConfig();
const isRemote = url.startsWith("libsql://") || url.startsWith("https://");

export default defineConfig({
  dialect: isRemote ? "turso" : "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: isRemote ? { url, authToken } : { url },
});
