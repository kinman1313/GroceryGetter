import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RecipeCatalogClient } from "@/components/RecipeCatalogClient";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { CATALOG_RECIPES } from "@/lib/public-recipes";
import { MEAL_CATEGORIES } from "@/lib/site";

export const dynamic = "force-dynamic";

function category(slug: string) {
  return MEAL_CATEGORIES.find((c) => c.slug === slug) ?? null;
}

export function generateStaticParams() {
  return MEAL_CATEGORIES.map((c) => ({ meal: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ meal: string }> }): Promise<Metadata> {
  const { meal } = await params;
  const cat = category(meal);
  if (!cat) return { title: "Recipes" };
  return {
    title: cat.title,
    description: `${cat.label} from the GroceryGetter recipe library.`,
    alternates: { canonical: `/recipes/meals/${cat.slug}` },
  };
}

export default async function MealCategoryPage({ params }: { params: Promise<{ meal: string }> }) {
  const { meal } = await params;
  const cat = category(meal);
  if (!cat) notFound();
  const recipes = CATALOG_RECIPES.filter((r) => r.mealType === cat.mealType);

  return (
    <main className="min-h-dvh">
      <div className="wood-trim" aria-hidden />
      <SiteHeader />
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">{cat.title}</h1>
        <p className="mt-2 text-sm text-ink-soft">{recipes.length} {cat.label.toLowerCase()} in the library.</p>
        <div className="mt-8">
          <RecipeCatalogClient recipes={recipes} initialMeal={cat.mealType} />
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
