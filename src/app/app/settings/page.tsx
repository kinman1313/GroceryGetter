import { requireViewer } from "@/lib/auth";
import { SettingsPanel } from "@/components/SettingsPanel";
import { billingMode } from "@/lib/services/billing";
import { krogerConnected } from "@/lib/services/kroger";
import { env } from "@/lib/env";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const v = await requireViewer();
  return <SettingsPanel profile={v.profile} user={{ email: v.user.email, name: v.user.name, plan: v.user.plan, planSource: v.user.planSource, isPro: v.isPro }} billing={billingMode()} kroger={env.kroger.enabled ? ((await krogerConnected(v.user.id)) ? "connected" : "available") : "off"} />;
}
