import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { ProfileInput, updateProfile } from "@/lib/services/profile";
import { ensureFreshDeals } from "@/lib/ingest/pipeline";

export const GET = route(async () => {
  const v = await requireViewer();
  return json({ profile: v.profile, user: { id: v.user.id, email: v.user.email, name: v.user.name, plan: v.user.plan, role: v.user.role }, isPro: v.isPro });
});

export const PUT = route(async (req) => {
  const v = await requireViewer();
  const patch = await body(req, ProfileInput);
  const { profile, zipChanged } = await updateProfile(v.user.id, patch);
  let ingest: { fresh: boolean; ran: boolean } | null = null;
  if ((zipChanged || patch.onboarded) && profile.zip) {
    const r = await ensureFreshDeals(profile.zip, profile.radiusMiles, { force: zipChanged, trigger: "lazy" });
    ingest = { fresh: r.fresh, ran: r.ran };
  }
  return json({ profile, ingest });
});
