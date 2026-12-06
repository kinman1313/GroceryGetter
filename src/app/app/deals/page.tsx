import { Suspense } from "react";
import { DealsBrowser } from "@/components/DealsBrowser";
import { requireViewer } from "@/lib/auth";

export const metadata = { title: "Deals" };

export default async function DealsPage() {
  const v = await requireViewer();
  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-bold">Deals within {v.profile.radiusMiles} miles of {v.profile.city ?? v.profile.zip}</h1><p className="text-sm text-ink-soft">Every price is normalized to per ounce / per count and compared with what the item normally costs. Tap a thumb when a deal is dead or sold out; three reports retire it for everyone.</p></div>
      <Suspense><DealsBrowser /></Suspense>
    </div>
  );
}
