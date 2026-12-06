import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { tripBySlug } from "@/lib/services/trips";
import { Brand } from "@/components/Brand";
import { ShareActions } from "@/components/ShareActions";
import { getViewer } from "@/lib/auth";
import { fmtMoney } from "@/lib/client";

export const dynamic = "force-dynamic";
const MEAL: Record<string, string> = { breakfast: "B", lunch: "L", dinner: "D", snack: "S" };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const v = await tripBySlug(slug);
  if (!v) return { title: "Receipt not found" };
  return { title: v.headline, description: v.sub, openGraph: { title: v.headline, description: v.sub, images: [{ url: `/api/share/${slug}/image`, width: 1200, height: 630 }] }, twitter: { card: "summary_large_image", title: v.headline, description: v.sub, images: [`/api/share/${slug}/image`] } };
}

export default async function SharePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ mine?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const [view, viewer] = await Promise.all([tripBySlug(slug), getViewer()]);
  if (!view) notFound();
  const { trip } = view;
  const mine = Boolean(sp.mine && viewer && viewer.household.id === trip.householdId);
  const days = [...new Set(view.meals.map((m) => m.dayIndex))];
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between"><Brand /><Link href={viewer ? "/app" : "/signup"} className="btn-ghost btn-sm">{viewer ? "Open app" : "Try it free"}</Link></div>
      {mine && <div className="mt-6 rounded-2xl bg-leaf-50 p-4 text-sm text-leaf-900">Trip saved. Staples you bought are now in your pantry. Share your card below.</div>}
      <article className="receipt mt-6">
        <div className="flex items-center justify-between text-xs text-ink-soft"><span>RECEIPT FLEX</span><span>{new Date(trip.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span></div>
        <h1 className="mt-3 text-3xl font-bold leading-tight">{view.headline}</h1>
        <p className="mt-2 text-sm text-ink-soft">{view.sub}</p>
        <div className="mt-5 grid grid-cols-3 gap-2 border-y border-dashed border-line py-4 text-center">
          <div><div className="text-2xl font-bold tabular-nums">{fmtMoney(trip.totalCents)}</div><div className="text-[11px] uppercase tracking-wide text-ink-soft">paid</div></div>
          <div><div className="text-2xl font-bold tabular-nums text-leaf-700">{fmtMoney(trip.savingsCents)}</div><div className="text-[11px] uppercase tracking-wide text-ink-soft">saved</div></div>
          <div><div className="text-2xl font-bold tabular-nums">{trip.itemCount}</div><div className="text-[11px] uppercase tracking-wide text-ink-soft">items</div></div>
        </div>
        {view.meals.length > 0 && (
          <div className="mt-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-soft">The menu</div>
            <div className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{days.map((d) => <div key={d}><span className="font-bold">Day {d + 1}</span> <span className="text-ink-soft">{view.meals.filter((m) => m.dayIndex === d).map((m) => `${MEAL[m.mealType] ?? ""} ${m.emoji} ${m.name}`).join(" · ")}</span></div>)}</div>
          </div>
        )}
        <div className="mt-4 text-center text-[10px] uppercase tracking-widest text-ink-soft">grocerygetter{trip.storeNames.length ? ` · ${trip.storeNames.slice(0, 3).join(" + ")}` : ""} · {view.householdName}</div>
      </article>
      <ShareActions slug={slug} headline={view.headline} mine={mine} tripId={trip.id} />
      {!viewer && (
        <div className="card mt-8 bg-leaf-900 p-6 text-center text-white">
          <div className="text-lg font-bold">Want the same list for your ZIP?</div>
          <p className="mt-1 text-sm text-white/80">GroceryGetter reads every grocery ad within 5 miles and builds a week of meals from what&apos;s actually cheap. Free to start.</p>
          <Link href={`/signup?ref=${slug}`} className="btn-primary mt-4 bg-white text-leaf-900 hover:bg-leaf-50">Get my deals</Link>
        </div>
      )}
    </main>
  );
}
