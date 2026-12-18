import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { completeTrip } from "@/lib/services/lists";

export const POST = route(async (req) => {
  const v = await requireMember("finish a trip and save what you saved");
  const { listId, actualTotalCents } = await body(req, z.object({ listId: z.string(), actualTotalCents: z.number().int().min(0).max(1_000_000).nullable().optional() }));
  const trip = await completeTrip(v.household.id, v.user.id, listId, { actualTotalCents });
  return json({ trip, shareUrl: `/share/${trip.shareSlug}` });
});
