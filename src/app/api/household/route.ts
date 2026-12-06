import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { householdOverview } from "@/lib/services/households";

export const GET = route(async () => {
  const v = await requireViewer();
  return json(await householdOverview(v.household.id));
});
