import { requireViewer } from "@/lib/auth";
import { activePlan } from "@/lib/services/plan";
import { UpgradeGate } from "@/components/UpgradeButton";
import { PlanBoard } from "@/components/PlanBoard";
import { env } from "@/lib/env";

export const metadata = { title: "Meal plan" };

export default async function PlanPage() {
  const v = await requireViewer();
  if (!v.isPro) return <UpgradeGate feature="Your 7-day meal plan, built from this week's discounts" trialEnded={v.trialEnded} />;
  const plan = await activePlan(v.household.id);
  return <PlanBoard initial={plan} profile={{ budgetCents: v.profile.weeklyBudgetCents, householdSize: v.profile.householdSize, mealsPerDay: v.profile.mealsPerDay, maxStores: v.profile.maxStores, macroTargets: v.profile.macroTargets, leftoverNight: v.profile.leftoverNight }} aiAvailable={env.anthropic.enabled} />;
}
