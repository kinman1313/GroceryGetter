import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, MapPin, Receipt, Sparkles, Users, Scale, RefreshCw } from "lucide-react";
import { Brand, BrandMark } from "@/components/Brand";
import { ThemeToggle } from "@/components/Theme";
import { ReceiptDemo } from "@/components/ReceiptDemo";
import { getViewer } from "@/lib/auth";
import { HeroZipStart, TryItButton } from "@/components/GuestPrompts";
import { env } from "@/lib/env";
import { safeJsonLd } from "@/lib/public-recipes";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export const dynamic = "force-dynamic";

const STEPS = [
  { icon: MapPin, title: "Tell us where and who", body: "ZIP code, household size, weekly budget, diet and macro targets. Two minutes, once." },
  { icon: RefreshCw, title: "We read every circular", body: "Every Tuesday night we pull the new weekly ads from every grocer within 5 miles and normalize each item to price per ounce, with BOGO and multi-buy math done for you." },
  { icon: Sparkles, title: "A menu built on the discounts", body: "A 7-day plan that only uses items 20%+ below their usual price, scored against your macros, with your pantry remembered." },
  { icon: Receipt, title: "Shop the list, flex the receipt", body: "An aisle-by-aisle list per store, shared live with your household. Finish the trip and share your savings card." },
];

export default async function Landing() {
  const v = await getViewer();

  const appJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "GroceryGetter",
        url: env.appUrl,
        logo: `${env.appUrl}/brand/icon-512.png`,
      },
      {
        "@type": "SoftwareApplication",
        name: "GroceryGetter",
        applicationCategory: "LifestyleApplication",
        operatingSystem: "Web",
        url: env.appUrl,
        description:
          "Scans weekly grocery circulars within 5 miles, computes true unit prices, builds a 7-day meal plan around local discounts, and generates a shared aisle-by-aisle shopping list.",
        offers: [
          { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
          { "@type": "Offer", name: "Pro", price: "5", priceCurrency: "USD" },
        ],
      },
    ],
  };

  return (
    <main className="min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(appJsonLd) }} />
      <div className="wood-trim" aria-hidden />
      <header className="border-b border-line bg-surface/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Brand tagline />
          <nav className="flex items-center gap-2 text-sm">
            <ThemeToggle />
            <Link href="/recipes" className="btn-ghost hidden sm:inline-flex">Recipes</Link>
            <Link href="/pricing" className="btn-ghost hidden sm:inline-flex">Pricing</Link>
            {v ? (
              <Link href="/app" className="btn-primary whitespace-nowrap">
                {v.isGuest ? "Back to my trial" : "Open app"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link href="/login" className="btn-ghost whitespace-nowrap">Sign in</Link>
                <Link href="/signup" className="btn-primary whitespace-nowrap">Start free</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Hero Stage */}
      <section className="ledger-grid relative border-b-2 border-line">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:gap-12 lg:py-20">
          <div className="fade-up min-w-0">
            <div className="mb-5 flex flex-wrap items-center gap-3.5">
              <BrandMark size={84} priority className="shadow-lg shadow-wood-dark/20" />
              <div className="space-y-1">
                <span className="badge-green">The Inflation Buster</span>
                <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">
                  Weekly Circular Ledger · 5-Mile Radius
                </div>
              </div>
            </div>

            <h1 className="mt-4 font-display text-3xl font-extrabold leading-[1.12] tracking-tight sm:text-4xl lg:text-[2.65rem]">
              <span className="block">Groceries are expensive.</span>
              <span className="block">Your time is worth even more.</span>
              <span className="mt-1 block text-leaf-700">YourGroceryGetter saves you time and money.</span>
            </h1>

            <p className="mt-5 max-w-xl text-base font-medium leading-relaxed text-ink sm:text-lg">
              We turn local grocery deals into a personalized weekly meal plan and shopping list, built around your family and your budget.
            </p>

            <div className="mt-4 max-w-xl rounded-r-xl border-l-4 border-citrus-400 bg-surface/85 px-4 py-3 text-sm leading-relaxed">
              <p className="font-semibold text-ink">
                Dinner figured out. Less time planning. More money in your pocket.
              </p>
              <p className="mt-1 font-display text-base font-bold text-leaf-700">
                Yes, it can be done. And we did it.
              </p>
            </div>

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-soft sm:text-base">
              GroceryGetter scans every weekly circular within 5 miles of you, finds what&apos;s actually cheap this week, and turns it into a 7-day meal plan and a store-by-store shopping list your whole household can check off together.
            </p>

            <div className="mt-7 space-y-3">
              {v ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="/app" className="btn-primary btn-lg">
                    {v.isGuest ? "Back to my trial" : "See this week's deals near me"}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link href="/pricing" className="btn-ghost btn-lg">How Pro works</Link>
                </div>
              ) : (
                <>
                  <HeroZipStart>🛒 Plan my week for free</HeroZipStart>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link href="/signup" className="btn-secondary">Create free account</Link>
                    <Link href="/pricing" className="btn-ghost">How Pro works</Link>
                  </div>
                </>
              )}
            </div>

            <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 font-mono text-xs font-semibold text-ink-soft">
              {["No signup required.", "No credit card.", "No app to download."].map((t) => (
                <li key={t} className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 shrink-0 text-leaf-600" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
          <ReceiptDemo />
        </div>
      </section>

      {/* How It Works — Weekly Circular Strip */}
      <section className="border-b border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="text-center">
            <span className="badge-amber">Tuesday Night Pipeline</span>
            <h2 className="mt-2 font-display text-3xl font-bold">How it works</h2>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-4">
            {STEPS.map((s, i) => (
              <div key={s.title} className="card-ledger relative flex flex-col p-5">
                <div className="flex items-center justify-between">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-leaf-500/30 bg-leaf-50 text-leaf-700">
                    <s.icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-bold tracking-widest text-ink-soft">
                    STEP 0{i + 1}
                  </span>
                </div>
                <div className="ledger-rule my-3.5" />
                <h3 className="font-display text-lg font-bold">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Core Value Pillars */}
      <section className="mx-auto grid max-w-6xl gap-6 px-4 py-16 sm:px-6 md:grid-cols-3">
        <Feature
          icon={Scale}
          accent="border-t-leaf-600"
          tag="UNIT MATH"
          title="Real unit prices, not sticker prices"
          body="“2 for $5” on 10.5 oz and “$3.49” on 16 oz get compared the only way that matters: cents per ounce vs the item's normal price. Loyalty-card and digital-coupon conditions are flagged, limits respected."
        />
        <Feature
          icon={Users}
          accent="border-t-citrus-400"
          tag="HOUSEHOLD SYNC"
          title="One list, whole household"
          body="Invite your partner or roommates with a code. Check-offs sync live, so nobody buys the chicken twice. Pantry memory keeps staples you already own off the list."
        />
        <Feature
          icon={Receipt}
          accent="border-t-tomato-600"
          tag="VIRAL RECEIPT"
          title="Receipt Flex"
          body="Finish a trip and get a shareable card: “I bought 7 days of groceries for a family of 4 for $71.58.” Honest numbers, pulled straight from your list."
        />
      </section>

      {/* Final Call to Action */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="receipt-stage overflow-hidden rounded-3xl border-2 border-wood-dark/40 shadow-[var(--shadow-card)]">
          <div className="wood-trim" aria-hidden />
          <div className="flex flex-col items-center gap-4 px-6 py-12 text-center sm:px-10">
            <span className="inline-flex items-center rounded-md border border-on-banner/25 bg-on-banner/10 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-citrus-400">
              No Credit Card · 5-Mile Scan
            </span>
            <h2 className="font-display text-3xl font-bold text-on-banner">
              Your first plan takes about a minute.
            </h2>
            <p className="max-w-lg text-sm leading-relaxed text-on-banner/85 sm:text-base">
              Try it now with no signup: we&apos;ll scan the ads in your ZIP and build your plan. Create a free account when you want to keep it, and your first 4 weeks of Pro are on us, no card needed. Deals and the shared list are free forever.
            </p>
            <div className="mt-2">
              {v ? (
                <Link href="/app" className="btn-banner btn-lg">
                  {v.isGuest ? "Back to my trial" : "Get started"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <TryItButton variant="banner">Try it free</TryItButton>
              )}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-dashed border-line bg-surface-2/60 py-8 text-center font-mono text-xs text-ink-soft">
        © {new Date().getFullYear()} GroceryGetter · Prices come from retailers&apos; published weekly ads and can change in store. ·{" "}
        <Link href="/recipes" className="underline underline-offset-2 hover:text-ink">Recipes</Link> ·{" "}
        <Link href="/pricing" className="underline underline-offset-2 hover:text-ink">Pricing</Link> ·{" "}
        <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</Link> ·{" "}
        <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link>
      </footer>
    </main>
  );
}

function Feature({
  icon: Icon,
  accent,
  tag,
  title,
  body,
}: {
  icon: typeof Scale;
  accent: string;
  tag: string;
  title: string;
  body: string;
}) {
  return (
    <div className={`card border-t-4 p-6 ${accent}`}>
      <div className="flex items-center justify-between">
        <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-wood/20 bg-citrus-100 text-citrus-600">
          <Icon className="h-5 w-5" />
        </div>
        <span className="font-mono text-[10px] font-bold tracking-widest text-ink-soft">{tag}</span>
      </div>
      <h3 className="mt-4 font-display text-xl font-bold">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">{body}</p>
    </div>
  );
}