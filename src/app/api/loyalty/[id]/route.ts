import { route, json } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { deleteCard, revealCard } from "@/lib/services/loyalty";

export const GET = route<{ id: string }>(async (_req, { params }) => {
  const v = await requireMember("save your loyalty cards");
  const card = await revealCard(v.household.id, params.id);
  return json({ card }, { headers: { "Cache-Control": "no-store" } });
});

export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  const v = await requireMember("save your loyalty cards");
  await deleteCard(v.household.id, params.id);
  return json({ ok: true });
});
