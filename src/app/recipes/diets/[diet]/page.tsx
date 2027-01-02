import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RecipeCatalogClient } from "@/components/RecipeCatalogClient";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { CATALOG_RECIPES } from "@/lib/public-recipes";
import { DIET_CATEGORIES } from "@/lib/site";

export const dynamic = "force-dynamic";

function category(slug: string) {
  return DIET_CATEGORIES.find((c) => c.slug === slug) ?? null;
}

export function generateStaticParams() {
  return DIET_CATEGORIES.map((c) => ({ diet: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ diet: string }> }): Promise<Metadata> {
  const { diet } = await params;
  const cat = category(diet);
  if (!cat) return { title: "Recipes" };
  return {
    title: `${cat.label} Recipes`,
    description: `${cat.label} recipes from the GroceryGetter library.`,
    alternates: { canonical: `/recipes/diets/${cat.slug}` },
  };
}

export default async function DietCategoryPage({ params }: { params: Promise<{ diet: string }> }) {
  const { diet } = await params;
  const cat = category(diet);
  if (!cat) notFound();
  const recipes = CATALOG_RECIPES.filter((r) => r.dietTags.includes(cat.tag));

  return (
    <main className="min-h-dvh">
      <div className="wood-trim" aria-hidden />
      <SiteHeader />
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">{cat.label} recipes</h1>
        <p className="mt-2 text-sm text-ink-soft">{recipes.length} recipes tagged {cat.label.toLowerCase()}.</p>
        <div className="mt-8">
          <RecipeCatalogClient recipes={recipes} initialDiet={cat.tag} />
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
