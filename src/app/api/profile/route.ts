import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { ProfileInput, updateProfile } from "@/lib/services/profile";
import { ensureFreshDeals } from "@/lib/ingest/pipeline";
import { recipeNames, repairPlanAllergens } from "@/lib/services/plan";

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
  // A new allergy takes effect on this week's plan right away: unsafe meals are swapped out now.
  let allergenFix: { replaced: string[]; removed: string[] } | null = null;
  if (patch.allergens) {
    const r = await repairPlanAllergens(v.household.id, v.user.id);
    if (r.replaced.length || r.removed.length) {
      const names = await recipeNames([...r.replaced.map((x) => x.from), ...r.removed]);
      allergenFix = { replaced: r.replaced.map((x) => names[x.from] ?? x.from), removed: r.removed.map((id) => names[id] ?? id) };
    }
  }
  return json({ profile, ingest, allergenFix });
});
