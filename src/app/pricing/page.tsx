import type { Metadata } from "next";
import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { UpgradeButton } from "@/components/UpgradeButton";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { getViewer } from "@/lib/auth";
import { PRO_FEATURES, billingMode, yearlyAvailable } from "@/lib/services/billing";
import { PRO_PRICE_CENTS, PRO_YEARLY_LABEL as yearlyPrice, PRO_YEARLY_SAVINGS_DOLLARS } from "@/lib/pricing";
import { SPONSORSHIP_POLICY, SUPPORT_EMAIL } from "@/lib/legal";
import { safeJsonLd } from "@/lib/public-recipes";
import { GUEST_RETENTION_DAYS } from "@/lib/services/guests";
import { PRO_TRIAL_DAYS } from "@/lib/auth/access";

const fmtPrice = `$${PRO_PRICE_CENTS / 100}`;

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Free local grocery deals, unit-price comparisons, and shared shopping lists forever. Pro adds 7-day deal-based meal plans and macro targets — 4 weeks free, then $5/mo.",
  alternates: { canonical: "/pricing" },
};

export const dynamic = "force-dynamic";

const FAQS: { q: string; a: string }[] = [
  {
    q: "Where do the prices come from?",
    a: "From the retailers' own published weekly circulars (the same ads you'd see in the app or mailer), read every Tuesday night so Wednesday's new week is ready in the morning. Live retailer APIs are used where they exist. Prices can differ in store; the community flags dead deals.",
  },
  {
    q: "What counts as a deal?",
    a: "We compute the effective price per ounce or per count for each item, including BOGO and 'N for $X' math, and compare it against the store's own regular price: the one printed in the ad, or one we've learned from that store's past prices. When we have neither yet, we use the product's typical U.S. price and mark the saving with ~. 20% or more below regular is a deal; the planner only cooks with those.",
  },
  {
    q: "Where does GroceryGetter work?",
    a: "The service is for shoppers in the United States. You enter a 5-digit US ZIP code. The default scan looks about 5 miles around that ZIP; you can change the radius in Settings.",
  },
  {
    q: "Which stores do you cover?",
    a: "We look for grocery stores near your ZIP and read the weekly ads those stores publish, plus Kroger-family shelf prices when that connection is configured. A store appears only when we can find it and its current ad or prices. We cannot promise every chain in every town.",
  },
  {
    q: "Can I filter for allergies?",
    a: "Yes. You can mark dairy, eggs, peanuts or tree nuts, soy, fish or shellfish, and gluten. Plans and swaps try to keep those foods off the menu, including other household members' allergies. Matching can still fail, products change, and ads do not list every ingredient. Always read labels. This is not medical advice.",
  },
  {
    q: "Can I shop at only one store?",
    a: "Yes. In Settings, set max stores per trip to 1. You can also exclude stores you do not want to use.",
  },
  {
    q: "Can I swap a meal?",
    a: "Yes, on Pro. Open the meal plan and swap a slot for another recipe that still fits the week's deals and your settings.",
  },
  {
    q: "Does Pro cover everyone in my household?",
    a: "Household members share the list, pantry, and plans. Pro is tied to each person's own account. Generating or swapping the 7-day meal plan requires Pro or a trial on the account that is signed in.",
  },
  {
    q: "What does a guest keep?",
    a: `You can try GroceryGetter without an account. What you enter stays in that guest session. If you do not come back for ${GUEST_RETENTION_DAYS} days, we delete the session and everything in it. Create an account to keep the pantry, plan, and list.`,
  },
  {
    q: "Can I get a refund?",
    a: `Payments are non-refundable, and we do not give credits for partial periods, except where the law requires it or when you switch between monthly and yearly plans. If something went wrong, email ${SUPPORT_EMAIL}.`,
  },
  {
    q: "How long is the free trial?",
    a: `New accounts get Pro free for ${PRO_TRIAL_DAYS} days, with no card needed. After that you stay on the free plan unless you subscribe.`,
  },
  { q: "Do you sell my data?", a: SPONSORSHIP_POLICY.pricingFaq },
];

const FREE = [
  "Every grocery deal within your radius, refreshed weekly",
  "True unit prices (per oz / per count) and discount vs normal",
  "Store-by-store comparison and community deal verification",
  "Shared household shopping list with live check-offs",
  "Pantry memory",
  "Receipt Flex share cards",
];

export default async function Pricing() {
  const v = await getViewer();
  const mode = billingMode();
  const sandbox = mode === "sandbox";
  const yearly = yearlyAvailable(mode);

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

  const buy = (monthlyLabel: string) => (
    <div className="space-y-2.5">
      <UpgradeButton className="w-full" label={monthlyLabel} />
      {yearly && (
        <UpgradeButton
          className="w-full"
          interval="year"
          variant="secondary"
          label={`Go yearly · ${yearlyPrice}/yr (save $${PRO_YEARLY_SAVINGS_DOLLARS})`}
        />
      )}
    </div>
  );

  return (
    <main className="min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(faqJsonLd) }} />
      <div className="wood-trim" aria-hidden />
      <SiteHeader maxWidth="max-w-5xl" />

      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <span className="badge-green">Honest Pricing · No Card To Start</span>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
            See what Pro saves you before you pay.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-ink-soft">
            The deals are free for everyone. Pro adds the brain: a weekly meal plan built from those deals, tuned to your macros, with the list already sorted by store and aisle. Every new account gets <b>4 weeks of Pro free</b>, no card needed; after that Pro is {fmtPrice} a month, or you stay on the free plan. Savings are estimates measured against each store&apos;s regular price, and we can&apos;t guarantee what you will save.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-2">
          {/* Free Tier */}
          <div className="card-ledger flex flex-col p-8">
            <div className="flex items-center justify-between">
              <div className="font-mono text-xs font-bold uppercase tracking-widest text-ink-soft">Free Forever</div>
              <span className="badge-gray">Deals &amp; List</span>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="font-mono text-4xl font-bold tabular-nums">$0</span>
              <span className="font-mono text-xs uppercase text-ink-soft">/ forever</span>
            </div>
            <div className="ledger-rule my-5" />
            <ul className="flex-1 space-y-3 text-sm">
              {FREE.map((f) => (
                <li key={f} className="flex gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-leaf-600" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <Link href={v ? "/app/deals" : "/signup"} className="btn-secondary mt-8 w-full">
              {v ? "Browse deals" : "Start free"}
            </Link>
          </div>

          {/* Pro Tier */}
          <div className="card relative flex flex-col overflow-hidden border-2 border-leaf-600 ring-4 ring-leaf-500/15">
            <div className="wood-trim" aria-hidden />
            <div className="flex flex-1 flex-col p-8">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-widest text-leaf-700">
                  <Sparkles className="h-3.5 w-3.5 text-citrus-600" />Pro Planner
                </div>
                <span className="badge-green">4 weeks free</span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="font-mono text-4xl font-bold tabular-nums">$5</span>
                <span className="font-mono text-xs uppercase text-ink-soft">/ month</span>
              </div>
              {yearly && (
                <p className="mt-1.5 text-sm">
                  or <b className="font-mono tabular-nums">{yearlyPrice} / year</b>{" "}
                  <span className="badge-green">save ${PRO_YEARLY_SAVINGS_DOLLARS}</span>
                </p>
              )}
              <p className="mt-2 font-mono text-xs font-bold text-leaf-700">
                First 4 weeks free for new accounts · no card needed
              </p>
              <p className="mt-1 text-xs text-ink-soft">Cancel any time. Everything in Free, plus:</p>
              <div className="ledger-rule my-5" />
              <ul className="flex-1 space-y-3 text-sm">
                {PRO_FEATURES.map((f) => (
                  <li key={f} className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-leaf-600" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-8">
                {v?.trial ? (
                  <div className="space-y-2.5">
                    <p className="rounded-xl border border-dashed border-citrus-600/45 bg-citrus-100/60 px-3 py-2 text-center text-sm">
                      You&apos;re on your free trial: <b className="font-mono tabular-nums">{v.trial.daysLeft} day{v.trial.daysLeft === 1 ? "" : "s"} left</b>.
                    </p>
                    {mode === "off" ? (
                      <Link href="/app/plan" className="btn-primary w-full">Open your plan</Link>
                    ) : (
                      buy("Keep Pro after the trial · $5/mo")
                    )}
                    {mode !== "off" && (
                      <p className="text-center text-xs text-ink-soft">
                        Your remaining trial days stay free; billing starts when the trial ends.
                      </p>
                    )}
                  </div>
                ) : v?.isGuest ? (
                  <Link href="/signup" className="btn-accent w-full">
                    Create your account · 4 free weeks of Pro
                  </Link>
                ) : v?.isPro ? (
                  <Link href="/app/plan" className="btn-primary w-full">
                    You&apos;re on Pro · open your plan
                  </Link>
                ) : !v ? (
                  <Link href="/signup" className="btn-accent w-full">
                    Start your 4 free weeks
                  </Link>
                ) : mode === "off" ? (
                  <button className="btn-primary w-full" disabled>Pro is coming soon</button>
                ) : (
                  buy("Upgrade to Pro · $5/mo")
                )}
              </div>
              {sandbox && (
                <p className="mt-3 text-center font-mono text-[11px] text-ink-soft">
                  Billing is in sandbox mode on this deployment: upgrading is instant and free.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Questions Ledger */}
        <div className="mx-auto mt-16 max-w-2xl">
          <div className="mb-6 flex items-center justify-between border-b-2 border-dashed border-line pb-3">
            <h2 className="font-display text-2xl font-bold">Questions</h2>
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">Straight Answers</span>
          </div>
          <div className="space-y-4 text-sm">
            {FAQS.map((item) => (
              <Faq key={item.q} q={item.q} a={item.a} />
            ))}
          </div>
        </div>

        <p className="mx-auto mt-12 max-w-2xl border-t border-dashed border-line pt-6 text-center text-xs text-ink-soft">
          Pro renews at the end of each month, or each year on the yearly plan, at the price shown at checkout until you cancel. Cancel any time in Settings and keep Pro to the end of the period you paid for. See the{" "}
          <Link href="/terms#pro" className="underline underline-offset-2">Terms of Service</Link> and{" "}
          <Link href="/privacy" className="underline underline-offset-2">Privacy Policy</Link>.
        </p>
      </div>
      <SiteFooter />
    </main>
  );
}

function Faq({ q, a }: { q: string; a: string }) {
  return (
    <div className="card-ledger p-5">
      <div className="font-display text-base font-bold text-ink">{q}</div>
      <p className="mt-1.5 leading-relaxed text-ink-soft">{a}</p>
    </div>
  );
}