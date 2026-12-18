import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { avatarUrl } from "@/lib/services/account";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const v = await getViewer();
  if (!v) redirect("/login?next=/app");
  if (!v.profile.onboarded) redirect("/onboarding");
  return <AppShell user={{ name: v.user.name, email: v.user.email, avatarUrl: avatarUrl(v.user.id, v.user.avatarUpdatedAt), isPro: v.isPro, trialDaysLeft: v.trial?.daysLeft ?? null, isAdmin: v.isAdmin, isGuest: v.isGuest, city: v.profile.city, zip: v.profile.zip }}>{children}</AppShell>;
}
