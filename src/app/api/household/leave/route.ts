import { route, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { leaveHousehold } from "@/lib/services/households";

export const POST = route(async () => {
  const v = await requireMember("leave a household");
  return json({ householdId: await leaveHousehold(v.user.id) });
});
