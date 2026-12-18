import Link from "next/link";
import { ArrowRight, CalendarDays, Camera, ListChecks, Sparkles, Tag } from "lucide-react";
import { requireViewer, PRO_TRIAL_DAYS } from "@/lib/auth";
import { nearbyContext, dealStats, topDealsByProduct } from "@/lib/services/deals";
import { safeActivePlan } from "@/lib/services/plan";
import { activeList } from "@/lib/services/lists";
import { pendingReceipt, receiptSavings } from "@/lib/services/receipts";
import { ReceiptScanner } from "@/components/ReceiptScanner";
import { Stat, Alert } from "@/components/ui";
import { DealCard } from "@/components/DealCard";
import { fmtMoney, timeAgo } from "@/lib/client";

export const metadata = { title: "Overview" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ welcome?: string; upgraded?: string }> }) {
  const v = await requireViewer();
  const sp = await searchParams;
  const zip = v.profile.zip!;
  const ctx = await nearbyContext({ userId: v.user.id, zip, radiusMiles: v.profile.radiusMiles, known: v.profile, excludedStoreIds: v.profile.excludedStoreIds });
  // The allergen check can rewrite the plan and its list, so it finishes before the list is read.
  const plan = await safeActivePlan(v.household.id, v.user.id);
  const [stats, top, list, pending, real] = await Promise.all([dealStats(ctx), topDealsByProduct(ctx, 8), activeList(v.household.id), pendingReceipt(v.household.id), receiptSavings(v.household.id)]);
  // Back from the store (items checked off, or sent to a cart): the moment to snap the receipt.
  const shopping = Boolean(list?.items.some((i) => i.storeName !== "Pantry" && (i.checked || i.cartStatus)));
  const listOpen = list ? list.items.filter((i) => !i.checked).length : 0;
  const chains = [...new Set(ctx.stores.filter((s) => ctx.chainSlugs.includes(s.chainSlug)).map((s) => s.chainName))];
  return (
    <div className="space-y-6">
      {sp.welcome && <Alert tone="success">Welcome{v.isGuest ? "" : `, ${v.user.name.split(" ")[0]}`}! We scanned {stats.chains} store circulars within {v.profile.radiusMiles} miles of {v.profile.city ?? zip}. {v.trial ? `Your ${Math.round(PRO_TRIAL_DAYS / 7)} free weeks of Pro start now, so your first meal plan is one click away.` : v.isPro ? "Your first meal plan is one click away." : "Browse the deals, or go Pro to get a meal plan built from them."}</Alert>}
      {sp.upgraded && <Alert tone="success">You&apos;re on Pro. Generate your first plan below.</Alert>}
      {pending ? (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-leaf-500/40 bg-leaf-50 p-4 text-sm text-leaf-900">
          <span className="flex items-center gap-2"><Camera className="h-4 w-4" />Your {pending.chainName ?? "receipt"} scan is ready. One tap finishes the trip.</span>
          <Link href={`/app/receipts/${pending.id}`} className="btn-primary btn-sm">Finish trip<ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
      ) : shopping && (
        <div className="card flex flex-wrap items-center justify-between gap-3 border-leaf-500/40 bg-leaf-50 p-4 text-sm text-leaf-900" data-testid="receipt-prompt">
          <span className="flex items-center gap-2"><Camera className="h-4 w-4 shrink-0" />Back from the store? Snap your receipt: we check off what you bought and log what you really saved.</span>
          <ReceiptScanner variant="primary" label="Scan receipt" />
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold">This week near {v.profile.city ?? zip}</h1><p className="text-sm text-ink-soft">{chains.length ? chains.slice(0, 6).join(" · ") + (chains.length > 6 ? ` +${chains.length - 6} more` : "") : "No circulars found yet for this ZIP."} · ads refreshed {timeAgo(stats.lastFetchedAt)}</p></div>
        <Link href="/app/deals" className="btn-secondary">All deals<ArrowRight className="h-4 w-4" /></Link>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Stores scanned" value={stats.chains} hint={`${ctx.stores.length} grocers within ${v.profile.radiusMiles} mi`} />
        <Stat label="Deals matched" value={stats.total} hint="priced per oz / per count" />
        <Stat label="Heavy discounts" value={stats.heavy} hint="20%+ below normal" tone="green" />
        {real.trips > 0
          ? <Stat label="Real savings" value={fmtMoney(real.savingsCents)} hint={`from ${real.trips} receipt${real.trips === 1 ? "" : "s"}`} tone="green" />
          : <Stat label="Weekly budget" value={fmtMoney(v.profile.weeklyBudgetCents)} hint={`${v.profile.householdSize} ${v.profile.householdSize === 1 ? "person" : "people"} · ${v.profile.mealsPerDay} meals/day`} />}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <div className="flex items-center gap-2 font-bold"><CalendarDays className="h-4 w-4 text-leaf-700" />Meal plan</div>
          {plan ? (
            <div className="mt-3">
              <div className="text-sm text-ink-soft">Week of {new Date(plan.plan.weekStart).toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {plan.slots.length} meals · {plan.plan.summary.storeNames.join(" + ")}</div>
              <div className="mt-2 flex items-baseline gap-2"><span className="text-2xl font-bold">{fmtMoney(plan.plan.summary.totalCents)}</span><span className="text-sm text-ink-soft">due at checkout</span><span className="badge-green">saves {fmtMoney(plan.plan.summary.savingsCents)}</span></div>
              <div className="mt-3 flex flex-wrap gap-1.5">{plan.slots.slice(0, 7).map((s) => <span key={s.id} className="chip">{s.recipe.emoji} {s.recipe.name}</span>)}</div>
              <Link href="/app/plan" className="btn-primary mt-4">Open plan<ArrowRight className="h-4 w-4" /></Link>
            </div>
          ) : v.isPro ? (
            <div className="mt-3"><p className="text-sm text-ink-soft">No plan yet. We&apos;ll build 7 days of meals from the {stats.heavy} heavily discounted items near you.</p><Link href="/app/plan" className="btn-primary mt-4"><Sparkles className="h-4 w-4" />Build this week&apos;s plan</Link></div>
          ) : (
            <div className="mt-3"><p className="text-sm text-ink-soft">Pro builds a 7-day menu from the {stats.heavy} heavy discounts near you, matched to your macros and ${Math.round(v.profile.weeklyBudgetCents / 100)} budget.</p><Link href="/pricing" className="btn-primary mt-4"><Sparkles className="h-4 w-4" />Upgrade · $5/mo</Link></div>
          )}
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-2 font-bold"><ListChecks className="h-4 w-4 text-leaf-700" />Shopping list</div>
          {list && list.items.length ? (
            <div className="mt-3">
              <div className="text-sm text-ink-soft">{listOpen} of {list.items.length} items left · est. {fmtMoney(list.items.filter((i) => !i.checked && i.storeName !== "Pantry").reduce((s, i) => s + i.estPriceCents, 0))}</div>
              <ul className="mt-3 space-y-1 text-sm">{list.items.filter((i) => !i.checked).slice(0, 5).map((i) => <li key={i.id} className="flex justify-between gap-2"><span className="truncate">{i.label}</span><span className="text-ink-soft">{i.storeName?.split(" – ")[0]}</span></li>)}</ul>
              <Link href="/app/list" className="btn-secondary mt-4">Open list<ArrowRight className="h-4 w-4" /></Link>
            </div>
          ) : (
            <div className="mt-3"><p className="text-sm text-ink-soft">Your household list is empty. Add deals from the deals page{v.isPro ? " or generate a plan" : ""}, and everyone in your household sees it live.</p><Link href="/app/list" className="btn-secondary mt-4">Open list</Link></div>
          )}
        </div>
      </div>
      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="flex items-center gap-2 font-bold"><Tag className="h-4 w-4 text-leaf-700" />Best deal per product this week</h2><Link href="/app/deals?sort=discount" className="text-sm font-semibold text-leaf-700">See all</Link></div>
        {top.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{top.map((d) => <DealCard key={d.id} deal={d} compact />)}</div> : <Alert tone="warn">No matched deals yet for {zip}. Circulars are fetched the first time a ZIP is used; refresh in a minute or check Settings → radius.</Alert>}
      </section>
    </div>
  );
}
