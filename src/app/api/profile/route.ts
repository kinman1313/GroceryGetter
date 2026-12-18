import { after } from "next/server";
import { route, body, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { ProfileInput, updateProfile } from "@/lib/services/profile";
import { ensureFreshDeals } from "@/lib/ingest/pipeline";
import { recipeNames, repairPlanAllergens } from "@/lib/services/plan";
import { guestMayUseZip, recordGuestZipScan } from "@/lib/services/guests";
import { UserError } from "@/lib/services/users";

export const GET = route(async () => {
  const v = await requireViewer();
  return json({ profile: v.profile, user: { id: v.user.id, email: v.user.email, name: v.user.name, plan: v.user.plan, role: v.user.role }, isPro: v.isPro });
});

export const PUT = route(async (req) => {
  const v = await requireViewer();
  const patch = await body(req, ProfileInput);
  // A guest can try any ZIP we already cover; a new one makes us scan it, which is limited (see guests.ts).
  if (v.isGuest && patch.zip && patch.zip !== v.profile.zip) {
    const gate = await guestMayUseZip(v.user.id, patch.zip);
    if (!gate.ok) throw new UserError(429, gate.message);
    if (gate.scan) await recordGuestZipScan(v.user.id, patch.zip);
  }
  const { profile, zipChanged } = await updateProfile(v.user.id, patch);
  let ingest: { fresh: boolean; ran: boolean } | null = null;
  if ((zipChanged || patch.onboarded) && profile.zip) {
    if (zipChanged && profile.onboarded && !patch.onboarded) {
      // Changing ZIP in Settings (after setup) returns at once; the new area's ads load behind the page (pages that need them wait for them themselves).
      const zip = profile.zip, radius = profile.radiusMiles;
      after(() => ensureFreshDeals(zip, radius, { force: !v.isGuest, trigger: "lazy", wait: true }).catch((e) => console.error("[profile] background ZIP refresh failed:", e)));
      ingest = { fresh: false, ran: true };
    } else {
      const r = await ensureFreshDeals(profile.zip, profile.radiusMiles, { force: zipChanged && !v.isGuest, trigger: "lazy" });
      ingest = { fresh: r.fresh, ran: r.ran };
    }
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
