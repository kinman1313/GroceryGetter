import { requireViewer } from "@/lib/auth";
import { householdOverview } from "@/lib/services/households";
import { HouseholdPanel } from "@/components/HouseholdPanel";
import { GuestWall } from "@/components/GuestPrompts";

export const metadata = { title: "Household" };

export default async function HouseholdPage() {
  const v = await requireViewer();
  if (v.isGuest) return <GuestWall title="Share your list with your household" body="Invite your partner or roommates so check-offs sync live. That needs an account, so create one and everything you built here comes along." />;
  const o = await householdOverview(v.household.id);
  return <HouseholdPanel household={o.household} members={o.members} trips={o.trips} me={v.user.id} />;
}
