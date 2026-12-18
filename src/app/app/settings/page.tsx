import { requireViewer } from "@/lib/auth";
import { SettingsPanel } from "@/components/SettingsPanel";
import { billingMode, yearlyAvailable } from "@/lib/services/billing";
import { krogerConnected } from "@/lib/services/kroger";
import { env } from "@/lib/env";
import { avatarUrl } from "@/lib/services/account";
import { listCards } from "@/lib/services/loyalty";
import { LOYALTY_CHAINS } from "@/lib/loyalty";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const v = await requireViewer();
  return <SettingsPanel profile={v.profile} user={{ email: v.user.email, name: v.user.name, avatarUrl: avatarUrl(v.user.id, v.user.avatarUpdatedAt), plan: v.user.plan, planSource: v.user.planSource, isPro: v.isPro, trialDaysLeft: v.trial?.daysLeft ?? null, trialEndsLabel: v.trial ? new Date(v.trial.endsAt).toLocaleDateString("en-US", { month: "long", day: "numeric" }) : null }} billing={billingMode()} yearly={yearlyAvailable()} cards={v.isGuest ? [] : await listCards(v.household.id)} loyaltyChains={LOYALTY_CHAINS} kroger={env.kroger.enabled && !v.isGuest ? ((await krogerConnected(v.user.id)) ? "connected" : "available") : "off"} guest={v.isGuest} />;
}
