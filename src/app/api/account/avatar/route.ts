import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { removeAvatar, setAvatar } from "@/lib/services/account";

export const POST = route(async (req) => {
  const v = await requireMember("add a profile photo");
  // ~200 KB of image is ~270 KB of base64; anything far beyond that is rejected before decoding.
  const { dataUrl } = await body(req, z.object({ dataUrl: z.string().max(400_000, "That photo is too large. Try a smaller one.") }));
  return json({ avatarUrl: await setAvatar(v.user.id, dataUrl) });
});

export const DELETE = route(async () => {
  const v = await requireMember("add a profile photo");
  await removeAvatar(v.user.id);
  return json({ avatarUrl: null });
});
