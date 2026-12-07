import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { deleteCard, revealCard } from "@/lib/services/loyalty";

export const GET = route<{ id: string }>(async (_req, { params }) => {
  const v = await requireViewer();
  const card = await revealCard(v.household.id, params.id);
  return json({ card }, { headers: { "Cache-Control": "no-store" } });
});

export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  const v = await requireViewer();
  await deleteCard(v.household.id, params.id);
  return json({ ok: true });
});
