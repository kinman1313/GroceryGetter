import { route, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { rotateInviteCode } from "@/lib/services/households";

export const POST = route(async () => {
  const v = await requireMember("invite your household");
  return json({ inviteCode: await rotateInviteCode(v.household.id) });
});
