import Link from "next/link";
import { Check } from "lucide-react";
import { Brand } from "@/components/Brand";
import { UpgradeButton } from "@/components/UpgradeButton";
import { getViewer } from "@/lib/auth";
import { PRO_FEATURES, billingMode, yearlyAvailable } from "@/lib/services/billing";
import { PRO_PRICE_CENTS, PRO_YEARLY_LABEL as yearlyPrice, PRO_YEARLY_SAVINGS_DOLLARS } from "@/lib/pricing";

const fmtPrice = `$${PRO_PRICE_CENTS / 100}`;
import { SPONSORSHIP_POLICY } from "@/lib/legal";

export const metadata = { title: "Pricing" };
export const dynamic = "force-dynamic";

const FREE = ["Every grocery deal within your radius, refreshed weekly", "True unit prices (per oz / per count) and discount vs normal", "Store-by-store comparison and community deal verification", "Shared household shopping list with live check-offs", "Pantry memory", "Receipt Flex share cards"];

export default async function Pricing() {
  const v = await getViewer();
  const mode = billingMode();
  const sandbox = mode === "sandbox";
  const yearly = yearlyAvailable(mode);
  const buy = (monthlyLabel: string) => (
    <div className="space-y-2">
      <UpgradeButton className="w-full" label={monthlyLabel} />
      {yearly && <UpgradeButton className="w-full" interval="year" variant="secondary" label={`Go yearly · ${yearlyPrice}/yr (save $${PRO_YEARLY_SAVINGS_DOLLARS})`} />}
    </div>
  );
  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between"><Brand /><Link href={v ? "/app" : "/login"} className="btn-ghost">{v ? "Open app" : "Sign in"}</Link></div>
      <div className="mx-auto mt-12 max-w-2xl text-center">
        <h1 className="text-4xl font-bold tracking-tight">See what Pro saves you before you pay.</h1>
        <p className="mt-4 text-ink-soft">The deals are free for everyone. Pro adds the brain: a weekly meal plan built from those deals, tuned to your macros, with the list already sorted by store and aisle. Every new account gets <b>4 weeks of Pro free</b>, no card needed; after that Pro is {fmtPrice} a month, or you stay on the free plan. Savings are estimates measured against each store&apos;s regular price, and we can&apos;t guarantee what you will save.</p>
      </div>
      <div className="mt-12 grid gap-6 md:grid-cols-2">
        <div className="card p-8">
          <div className="text-sm font-bold uppercase tracking-wide text-ink-soft">Free</div>
          <div className="mt-2 text-4xl font-bold">$0</div>
          <ul className="mt-6 space-y-2.5 text-sm">{FREE.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-leaf-600" />{f}</li>)}</ul>
          <Link href={v ? "/app/deals" : "/signup"} className="btn-secondary mt-8 w-full">{v ? "Browse deals" : "Start free"}</Link>
        </div>
        <div className="card relative overflow-hidden border-leaf-500 p-8 ring-2 ring-leaf-500/30">
          <div className="absolute right-4 top-4 badge-amber">Most popular</div>
          <div className="text-sm font-bold uppercase tracking-wide text-leaf-700">Pro</div>
          <div className="mt-2 flex items-baseline gap-1"><span className="text-4xl font-bold">$5</span><span className="text-ink-soft">/ month</span></div>
          {yearly && <p className="mt-1 text-sm">or <b>{yearlyPrice} / year</b> <span className="badge-green">save ${PRO_YEARLY_SAVINGS_DOLLARS}</span></p>}
          <p className="mt-1 text-xs font-semibold text-leaf-700">First 4 weeks free for new accounts · no card needed</p>
          <p className="mt-1 text-xs text-ink-soft">Cancel any time. Everything in Free, plus:</p>
          <ul className="mt-6 space-y-2.5 text-sm">{PRO_FEATURES.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-leaf-600" />{f}</li>)}</ul>
          <div className="mt-8">{v?.trial ? (
            <div className="space-y-2">
              <p className="text-center text-sm">You&apos;re on your free trial: <b>{v.trial.daysLeft} day{v.trial.daysLeft === 1 ? "" : "s"} left</b>.</p>
              {mode === "off" ? <Link href="/app/plan" className="btn-primary w-full">Open your plan</Link> : buy("Keep Pro after the trial · $5/mo")}
              {mode !== "off" && <p className="text-center text-xs text-ink-soft">Your remaining trial days stay free; billing starts when the trial ends.</p>}
            </div>
          ) : v?.isGuest ? <Link href="/signup" className="btn-primary w-full">Create your account · 4 free weeks of Pro</Link> : v?.isPro ? <Link href="/app/plan" className="btn-primary w-full">You&apos;re on Pro · open your plan</Link> : !v ? <Link href="/signup" className="btn-primary w-full">Start your 4 free weeks</Link> : mode === "off" ? <button className="btn-primary w-full" disabled>Pro is coming soon</button> : buy("Upgrade to Pro · $5/mo")}</div>
          {sandbox && <p className="mt-3 text-center text-xs text-ink-soft">Billing is in sandbox mode on this deployment: upgrading is instant and free.</p>}
        </div>
      </div>
      <div className="mx-auto mt-16 max-w-2xl space-y-6 text-sm">
        <h2 className="text-xl font-bold">Questions</h2>
        <Faq q="Where do the prices come from?" a="From the retailers' own published weekly circulars (the same ads you'd see in the app or mailer), read every Tuesday night so Wednesday's new week is ready in the morning. Live retailer APIs are used where they exist. Prices can differ in store; the community flags dead deals." />
        <Faq q="What counts as a deal?" a="We compute the effective price per ounce or per count for each item, including BOGO and 'N for $X' math, and compare it against the store's own regular price: the one printed in the ad, or one we've learned from that store's past prices. When we have neither yet, we use the product's typical U.S. price and mark the saving with ~. 20% or more below regular is a deal; the planner only cooks with those." />
        <Faq q="Do you sell my data?" a={SPONSORSHIP_POLICY.pricingFaq} />
      </div>
      <p className="mx-auto mt-12 max-w-2xl text-center text-xs text-ink-soft">Pro renews at the end of each month, or each year on the yearly plan, at the price shown at checkout until you cancel. Cancel any time in Settings and keep Pro to the end of the period you paid for. See the <Link href="/terms#pro" className="underline">Terms of Service</Link> and <Link href="/privacy" className="underline">Privacy Policy</Link>.</p>
    </main>
  );
}

function Faq({ q, a }: { q: string; a: string }) {
  return <div><div className="font-semibold">{q}</div><p className="mt-1 text-ink-soft">{a}</p></div>;
}
