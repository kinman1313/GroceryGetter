import { z } from "zod";
import { route, body, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { listCards, saveCard } from "@/lib/services/loyalty";

export const GET = route(async () => {
  const v = await requireMember("save your loyalty cards");
  return json({ cards: await listCards(v.household.id) });
});

export const POST = route(async (req) => {
  const v = await requireMember("save your loyalty cards");
  const input = await body(req, z.object({ chainSlug: z.string().min(1).max(60), number: z.string().max(80) }));
  return json({ card: await saveCard(v.household.id, v.user.id, input.chainSlug, input.number) });
});
