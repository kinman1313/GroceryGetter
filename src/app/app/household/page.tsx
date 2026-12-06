import { requireViewer } from "@/lib/auth";
import { householdOverview } from "@/lib/services/households";
import { HouseholdPanel } from "@/components/HouseholdPanel";

export const metadata = { title: "Household" };

export default async function HouseholdPage() {
  const v = await requireViewer();
  const o = await householdOverview(v.household.id);
  return <HouseholdPanel household={o.household} members={o.members} trips={o.trips} me={v.user.id} />;
}
