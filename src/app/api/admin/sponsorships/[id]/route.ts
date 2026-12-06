import { route, body, json } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { SponsorshipInput, deleteSponsorship, updateSponsorship } from "@/lib/services/sponsorships";

export const PATCH = route<{ id: string }>(async (req, { params }) => {
  await requireAdmin();
  return json({ sponsorship: await updateSponsorship(params.id, await body(req, SponsorshipInput.partial())) });
});
export const DELETE = route<{ id: string }>(async (_req, { params }) => {
  await requireAdmin();
  await deleteSponsorship(params.id);
  return json({ ok: true });
});
