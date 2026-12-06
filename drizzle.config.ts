import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL ?? "file:./data/grocerygetter.db";
const isRemote = url.startsWith("libsql://") || url.startsWith("https://");

export default defineConfig({
  dialect: isRemote ? "turso" : "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: isRemote ? { url, authToken: process.env.TURSO_AUTH_TOKEN } : { url },
});
