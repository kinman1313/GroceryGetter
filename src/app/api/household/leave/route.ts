import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { leaveHousehold } from "@/lib/services/households";

export const POST = route(async () => {
  const v = await requireViewer();
  return json({ householdId: await leaveHousehold(v.user.id) });
});
