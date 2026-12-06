import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { rotateInviteCode } from "@/lib/services/households";

export const POST = route(async () => {
  const v = await requireViewer();
  return json({ inviteCode: await rotateInviteCode(v.household.id) });
});
