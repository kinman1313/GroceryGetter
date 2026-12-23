import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Brand } from "@/components/Brand";
import { ThemeToggle } from "@/components/Theme";
import { TryItButton } from "@/components/GuestPrompts";
import { RecipeCatalogClient } from "@/components/RecipeCatalogClient";
import { PUBLIC_RECIPES, safeJsonLd } from "@/lib/public-recipes";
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

export default function RecipesIndexPage() {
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
      <header className="border-b border-line bg-surface/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Brand tagline />
          <nav className="flex items-center gap-2 text-sm">
            <ThemeToggle />
            <Link href="/pricing" className="btn-ghost hidden sm:inline-flex">Pricing</Link>
            <Link href="/login" className="btn-ghost whitespace-nowrap">Sign in</Link>
            <Link href="/signup" className="btn-primary whitespace-nowrap">Start free</Link>
          </nav>
        </div>
      </header>

      <section className="ledger-grid border-b-2 border-line">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <span className="badge-green">{PUBLIC_RECIPES.length} Kitchen Index Cards</span>
          <h1 className="mt-3 max-w-3xl font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
            Budget-friendly recipes built for this week&apos;s grocery ads.
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-soft">
            Every recipe includes per-serving calories, protein, carbs, and fat—and pairs automatically with the deepest discounts from weekly circulars within 5 miles of your ZIP code.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <TryItButton variant="accent">Build a 7-day plan from local deals</TryItButton>
            <Link href="/" className="btn-secondary">
              How GroceryGetter works
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <RecipeCatalogClient recipes={PUBLIC_RECIPES} />
      </section>

      <footer className="border-t border-dashed border-line bg-surface-2/60 py-8 text-center font-mono text-xs text-ink-soft">
        © {new Date().getFullYear()} GroceryGetter ·{" "}
        <Link href="/" className="underline underline-offset-2 hover:text-ink">Home</Link> ·{" "}
        <Link href="/pricing" className="underline underline-offset-2 hover:text-ink">Pricing</Link> ·{" "}
        <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</Link> ·{" "}
        <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link>
      </footer>
    </main>
  );
}