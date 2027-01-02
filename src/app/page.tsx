import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, MapPin, Receipt, Sparkles, Users, Scale, RefreshCw } from "lucide-react";
import { ReceiptDemo } from "@/components/ReceiptDemo";
import { getViewer } from "@/lib/auth";
import { HeroZipStart, TryItButton } from "@/components/GuestPrompts";
import { env } from "@/lib/env";
import { safeJsonLd, getPublicRecipe } from "@/lib/public-recipes";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SampleWeek } from "@/components/SampleWeek";
import { Testimonials } from "@/components/Testimonials";
import { InstallHowTo } from "@/components/InstallHowTo";
import { FoodPhoto } from "@/components/FoodPhoto";
import { FEATURED_RECIPE_IDS, HERO_CTA, SETUP_TIME_CLAIM, SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site";
import { foodPhotoForRecipe, FOOD_PHOTO_CREDITS } from "@/data/food-photos";
import { PRO_PRICE_CENTS } from "@/lib/pricing";
import { PRO_TRIAL_DAYS } from "@/lib/auth/access";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

export const dynamic = "force-dynamic";

const STEPS = [
  { icon: MapPin, title: "Tell us where and who", body: `ZIP code, household size, weekly budget, diet and any allergies. Setup takes ${SETUP_TIME_CLAIM}, once.` },
  { icon: RefreshCw, title: "We read the weekly ads", body: "We pull the current weekly ads from grocers near your US ZIP, usually within 5 miles, and compare items by unit price, including BOGO and multi-buy math." },
  { icon: Sparkles, title: "Pro builds the week's menu", body: "On Pro, or during the free trial, we turn those deals into a 7-day meal plan scored against your budget and macros, using what is already in your pantry." },
  { icon: Receipt, title: "Shop, then share the trip", body: "Free accounts get a shared household list. Pro sorts that list aisle by aisle for each store. After the trip you can share a savings card." },
];

export default async function Landing() {
  const v = await getViewer();
  const featured = FEATURED_RECIPE_IDS.map((id) => getPublicRecipe(id)).filter((r) => r != null);

  const appJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        name: "GroceryGetter",
        url: env.appUrl,
        logo: `${env.appUrl}/brand/icon-512.png`,
        email: "hello@yourgrocerygetter.com",
      },
      {
        "@type": "SoftwareApplication",
        name: "GroceryGetter",
        applicationCategory: "LifestyleApplication",
        operatingSystem: "Web",
        url: env.appUrl,
        description: SITE_DESCRIPTION,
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
      <SiteHeader />

      <section className="hero-wash relative border-b-2 border-line">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-6 px-4 py-5 sm:gap-10 sm:px-6 sm:py-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12 lg:py-16">
          <div className="fade-up min-w-0">
            <p className="text-sm font-semibold text-leaf-700">
              Weekly grocery sales near your ZIP
            </p>

            <h1 className="mt-2 font-display text-[1.85rem] font-extrabold leading-[1.08] tracking-[-0.025em] text-ink sm:mt-4 sm:text-5xl lg:text-[3.45rem]">
              A week of dinners planned from{" "}
              <span className="text-leaf-700 underline decoration-citrus-400 decoration-[4px] underline-offset-[5px] sm:decoration-[5px] sm:underline-offset-[6px]">
                this week&apos;s local grocery sales.
              </span>
            </h1>

            <p className="mt-3 max-w-xl text-[15px] leading-[1.55] text-ink-soft sm:mt-5 sm:text-[17px] sm:leading-[1.65]">
              Enter a ZIP to see nearby deals for free. Pro turns those sales into a{" "}
              <strong className="font-semibold text-ink">7-day meal plan</strong> and an{" "}
              <strong className="font-semibold text-ink">aisle-by-aisle shopping list</strong> for your household and budget.
            </p>

            <div className="mt-4 sm:mt-6">
              {v ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Link href="/app" className="btn-accent btn-lg">
                    {v.isGuest ? "Back to my trial" : "See this week's deals near me"}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link href="/pricing" className="btn-ghost btn-lg">How Pro works</Link>
                </div>
              ) : (
                <>
                  <HeroZipStart>{HERO_CTA}</HeroZipStart>
                  <p className="mt-3 text-sm text-ink-soft">
                    Free to use. Pro is ${PRO_PRICE_CENTS / 100} a month.{" "}
                    <Link href="/pricing" className="font-semibold text-leaf-700 underline decoration-leaf-600/40 underline-offset-4 transition hover:text-leaf-900 hover:decoration-leaf-700">
                      Compare plans
                    </Link>
                  </p>
                </>
              )}
            </div>
          </div>
          <ReceiptDemo />
        </div>
      </section>

      <section className="border-b border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="text-center">
            <span className="badge-amber">Weekly ads</span>
            <h2 className="mt-2 font-display text-3xl font-bold">How it works</h2>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-4">
            {STEPS.map((s, i) => (
              <div key={s.title} className="card-ledger relative flex flex-col p-5">
                <div className="flex items-center justify-between">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-leaf-500/30 bg-leaf-50 text-leaf-700">
                    <s.icon className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-bold tracking-wide text-ink-soft">
                    Step {i + 1}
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

      <SampleWeek />

      <section className="border-b border-line">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-12 text-center sm:px-6">
          <h2 className="font-display text-3xl font-bold">See this week&apos;s sales near you</h2>
          <p className="max-w-xl text-sm leading-relaxed text-ink-soft">
            Trying it takes {SETUP_TIME_CLAIM} and does not need an account. New accounts get {PRO_TRIAL_DAYS} days of Pro free, then ${PRO_PRICE_CENTS / 100} a month if you keep meal plans.
          </p>
          {v ? (
            <Link href="/app" className="btn-accent btn-lg">
              {v.isGuest ? "Back to my trial" : "Open the app"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <TryItButton variant="accent">{HERO_CTA}</TryItButton>
          )}
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 py-16 sm:px-6 md:grid-cols-3">
        <Feature
          icon={Scale}
          accent="border-t-leaf-600"
          tag="Free"
          title="Real unit prices, not sticker prices"
          body="“2 for $5” on 10.5 oz and “$3.49” on 16 oz get compared as cents per ounce against the item's normal price. Loyalty-card and digital-coupon conditions are flagged."
        />
        <Feature
          icon={Users}
          accent="border-t-citrus-400"
          tag="Free"
          title="One list, whole household"
          body="Invite your partner or roommates with a code. Check-offs sync live. Pantry memory keeps staples you already own off the list."
        />
        <Feature
          icon={Receipt}
          accent="border-t-tomato-600"
          tag="Free"
          title="Share a trip receipt"
          body="Finish a trip and get a shareable card with the trip total and savings from your list. Sample numbers on this page are illustrations, not a promise of what you will save."
        />
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-3xl font-bold">A few recipes from the library</h2>
              <p className="mt-2 max-w-xl text-sm text-ink-soft">These are public recipes. A weekly plan that matches them to local sales is a Pro feature.</p>
            </div>
            <Link href="/recipes" className="btn-secondary">Browse all recipes</Link>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((r) => {
              const photo = foodPhotoForRecipe(r.id);
              return (
                <Link key={r.id} href={`/recipes/${r.id}`} className="card-ledger card-interactive flex flex-col overflow-hidden">
                  {photo ? (
                    <div className="aspect-[4/3] bg-paper-2">
                      <FoodPhoto photo={photo} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px" />
                    </div>
                  ) : (
                    <div className="px-5 pt-5 text-2xl">{r.emoji}</div>
                  )}
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="badge-gray">{r.cuisine}</span>
                    </div>
                    <h3 className="mt-3 font-display text-lg font-bold">{r.name}</h3>
                    <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-ink-soft">{r.description}</p>
                    <div className="mt-3 text-xs font-bold text-ink-soft">{r.timeLabel}</div>
                  </div>
                </Link>
              );
            })}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-ink-soft">
            Meal photos are stock images of similar dishes, not customer photos.{" "}
            {FOOD_PHOTO_CREDITS.map((photo, i) => (
              <span key={photo.src}>
                {i > 0 ? " · " : ""}
                <a href={photo.sourceUrl} className="underline underline-offset-2 hover:text-ink" rel="noreferrer">
                  {photo.credit}
                </a>
              </span>
            ))}
          </p>
        </div>
      </section>

      <Testimonials />

      <InstallHowTo />

      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="receipt-stage overflow-hidden rounded-3xl border-2 border-wood-dark/40 shadow-[var(--shadow-card)]">
          <div className="wood-trim" aria-hidden />
          <div className="flex flex-col items-center gap-4 px-6 py-12 text-center sm:px-10">
            <span className="inline-flex items-center rounded-md border border-on-banner/25 bg-on-banner/10 px-2.5 py-1 text-xs font-bold uppercase tracking-widest text-citrus-400">
              No credit card · 5-mile scan
            </span>
            <h2 className="font-display text-3xl font-bold text-on-banner">
              Setup takes {SETUP_TIME_CLAIM}.
            </h2>
            <p className="max-w-lg text-sm leading-relaxed text-on-banner/85 sm:text-base">
              Try it with no signup: we scan the ads in your ZIP. Create a free account to keep what you built. New accounts get {PRO_TRIAL_DAYS} days of Pro, no card needed. After that, deals and the shared list stay free.
            </p>
            <div className="mt-2">
              {v ? (
                <Link href="/app" className="btn-banner btn-lg">
                  {v.isGuest ? "Back to my trial" : "Get started"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <TryItButton variant="banner">{HERO_CTA}</TryItButton>
              )}
            </div>
          </div>
        </div>
      </section>

      <SiteFooter note="Prices come from retailers' published weekly ads and can change in store." />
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
        <span className="text-xs font-bold tracking-wide text-ink-soft">{tag}</span>
      </div>
      <h3 className="mt-4 font-display text-xl font-bold">{title}</h3>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">{body}</p>
    </div>
  );
}
