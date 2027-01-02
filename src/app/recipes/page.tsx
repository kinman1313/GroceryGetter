import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { TryItButton } from "@/components/GuestPrompts";
import { RecipeCatalogClient } from "@/components/RecipeCatalogClient";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { PUBLIC_RECIPES, safeJsonLd } from "@/lib/public-recipes";
import { loadCatalogPage } from "@/lib/recipe-catalog-page";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  title: "Budget-Friendly Recipes & Macro Meal Ideas",
  description: `Browse ${PUBLIC_RECIPES.length} budget-friendly recipes with full macros, simple prep steps, and weekly circular deal matching across American, Tex-Mex, Italian, Asian, Mediterranean, Southern, and Indian cuisines.`,
  alternates: { canonical: "/recipes" },
  openGraph: {
    title: "Budget-Friendly Recipes & Macro Meal Ideas · GroceryGetter",
    description: `Browse ${PUBLIC_RECIPES.length} real home-cooked recipes engineered to pair with weekly supermarket circulars.`,
    url: "/recipes",
    type: "website",
  },
};

export const dynamic = "force-dynamic";

export default async function RecipesIndexPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const catalog = loadCatalogPage(await searchParams);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "GroceryGetter Budget Recipe Library",
    description: metadata.description,
    url: `${env.appUrl}/recipes`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: PUBLIC_RECIPES.length,
      itemListElement: PUBLIC_RECIPES.slice(0, 50).map((r, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: `${env.appUrl}/recipes/${r.id}`,
        name: r.name,
      })),
    },
  };

  return (
    <main className="min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <div className="wood-trim" aria-hidden />
      <SiteHeader />

      <section className="ledger-grid border-b-2 border-line">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <span className="badge-green">{PUBLIC_RECIPES.length} recipes</span>
          <h1 className="mt-3 max-w-3xl font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
            Budget-friendly recipes built for this week&apos;s grocery ads.
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-soft">
            Every recipe includes per-serving calories, protein, carbs, and fat. Pairing a week of meals to the deepest local discounts is a Pro feature.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <TryItButton variant="accent">Try it free</TryItButton>
            <Link href="/" className="btn-secondary">
              How GroceryGetter works
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <RecipeCatalogClient {...catalog} />
      </section>

      <SiteFooter />
    </main>
  );
}
