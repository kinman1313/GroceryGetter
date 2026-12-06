import { route, body, json } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { SponsorshipInput, createSponsorship, listSponsorships } from "@/lib/services/sponsorships";

export const GET = route(async () => { await requireAdmin(); return json({ sponsorships: await listSponsorships() }); });
export const POST = route(async (req) => {
  await requireAdmin();
  return json({ sponsorship: await createSponsorship(await body(req, SponsorshipInput)) });
});
