import { billingMode } from "@/lib/services/billing";
import { adminOverview } from "@/lib/services/admin";
import { listSponsorships } from "@/lib/services/sponsorships";
import { AdminConsole } from "@/components/AdminConsole";
import { CATALOG } from "@/data/catalog";
import { env } from "@/lib/env";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  const [overview, sponsorships] = await Promise.all([adminOverview(), listSponsorships()]);
  return <AdminConsole overview={overview} sponsorships={sponsorships} products={CATALOG.map((c) => ({ id: c.id, name: c.name.split("(")[0].trim() }))} config={{ ai: env.anthropic.enabled, stripe: env.stripe.enabled, billing: billingMode(), kroger: env.kroger.enabled, instacart: env.instacart.apiKey ? `${env.instacart.environment}${env.instacart.affiliateActive ? ", affiliate on" : ", affiliate pending"}` : "", walmart: env.walmart.enabled, walmartApi: env.walmartApi.enabled, mode: env.dealSourceMode, db: env.databaseUrl.startsWith("libsql") ? "turso" : "sqlite" }} />;
}
