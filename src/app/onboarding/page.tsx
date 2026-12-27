import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { Brand } from "@/components/Brand";
import { OnboardingWizard } from "@/components/OnboardingWizard";
import { PANTRY_QUICK_PICKS } from "@/lib/services/pantry";

export const metadata = { title: "Set up your household" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ zipped?: string }>;
}) {
  const [v, sp] = await Promise.all([getViewer(), searchParams]);
  if (!v) redirect("/login?next=/onboarding");
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex items-center justify-between">
        <Brand />
        <span className="text-xs text-ink-soft">
          {v.isGuest ? "Trying it free: nothing is saved until you create an account" : `Signed in as ${v.user.email}`}
        </span>
      </div>
      <OnboardingWizard
        profile={v.profile}
        quickPicks={PANTRY_QUICK_PICKS}
        startAfterZip={Boolean(sp.zipped && v.profile.zip)}
      />
    </main>
  );
}