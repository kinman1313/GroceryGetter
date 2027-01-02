import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Clock } from "lucide-react";
import { TryItButton } from "@/components/GuestPrompts";
import { PublicRecipeCard } from "@/components/PublicRecipeCard";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { PUBLIC_RECIPES, getPublicRecipe, getRelatedRecipes, safeJsonLd } from "@/lib/public-recipes";
import { recipeTotalIso } from "@/lib/recipe-display";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return PUBLIC_RECIPES.map((r) => ({ id: r.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const recipe = getPublicRecipe(id);
  if (!recipe) return { title: "Recipe Not Found" };

  const title = `${recipe.name} (${recipe.timeLabel} ${recipe.cuisine} Recipe)`;
  const description = `${recipe.description} ${recipe.timeLabel} · ${recipe.macrosPerServing.calories} kcal, ${recipe.macrosPerServing.proteinG}g protein per serving. See which stores near you have the ingredients on sale this week.`;

  return {
    title,
    description,
    alternates: { canonical: `/recipes/${recipe.id}` },
    openGraph: {
      title: `${recipe.name} · GroceryGetter`,
      description,
      url: `/recipes/${recipe.id}`,
      type: "article",
    },
  };
}

export default async function PublicRecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const recipe = getPublicRecipe(id);
  if (!recipe) notFound();

  const related = getRelatedRecipes(recipe, 6);
  const url = `${env.appUrl}/recipes/${recipe.id}`;

  const recipeJsonLd = {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: recipe.name,
    description: recipe.description,
    image: [`${env.appUrl}/opengraph-image.png`],
    author: { "@type": "Organization", name: "GroceryGetter", url: env.appUrl },
    prepTime: `PT${recipe.prepMinutes}M`,
    cookTime: `PT${recipe.cookMinutes}M`,
    totalTime: recipeTotalIso({ prepMinutes: recipe.prepMinutes, cookMinutes: recipe.cookMinutes, restMinutes: recipe.restMinutes }),
    recipeYield: `${recipe.servings} servings`,
    recipeCategory: recipe.mealType.charAt(0).toUpperCase() + recipe.mealType.slice(1),
    recipeCuisine: recipe.cuisine,
    keywords: [recipe.cuisine, recipe.mealType, "budget recipe", ...recipe.dietTags.map((t) => t.replace(/_/g, " "))].join(", "),
    nutrition: {
      "@type": "NutritionInformation",
      calories: `${recipe.macrosPerServing.calories} calories`,
      proteinContent: `${recipe.macrosPerServing.proteinG} g`,
      carbohydrateContent: `${recipe.macrosPerServing.carbsG} g`,
      fatContent: `${recipe.macrosPerServing.fatG} g`,
    },
    recipeIngredient: recipe.ingredients.map(
      (i) => `${i.formattedQty} ${i.name}${i.note ? ` (${i.note})` : ""}${i.optional ? " (optional)" : ""}`,
    ),
    recipeInstructions: recipe.instructions.map((text, idx) => ({
      "@type": "HowToStep",
      position: idx + 1,
      text,
    })),
    url,
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: env.appUrl },
      { "@type": "ListItem", position: 2, name: "Recipes", item: `${env.appUrl}/recipes` },
      { "@type": "ListItem", position: 3, name: recipe.name, item: url },
    ],
  };

  return (
    <main className="min-h-dvh">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(recipeJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbJsonLd) }} />

      <div className="wood-trim" aria-hidden />
      <SiteHeader maxWidth="max-w-5xl" />

      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-2 font-mono text-xs text-ink-soft">
          <Link href="/recipes" className="inline-flex items-center gap-1 font-bold text-leaf-700 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" />All recipes
          </Link>
          <span>/</span>
          <span>{recipe.cuisine}</span>
          <span>/</span>
          <span className="truncate text-ink">{recipe.name}</span>
        </nav>

        <PublicRecipeCard recipe={recipe} />

        {/* Local Circular Conversion Banner */}
        <section className="receipt-stage mt-10 overflow-hidden rounded-3xl border-2 border-wood-dark/40 shadow-[var(--shadow-card)]">
          <div className="wood-trim" aria-hidden />
          <div className="flex flex-col items-start justify-between gap-5 px-6 py-8 sm:flex-row sm:items-center sm:px-8">
            <div className="max-w-xl">
              <span className="inline-flex items-center rounded-md border border-on-banner/25 bg-on-banner/10 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-widest text-citrus-400">
                Weekly Circular Matcher
              </span>
              <h2 className="mt-2 font-display text-2xl font-bold text-on-banner">
                Cook {recipe.name} from this week&apos;s local sales.
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-on-banner/85">
                Enter your ZIP code to scan weekly grocery flyers within 5 miles, build a 7-day plan around what&apos;s actually discounted, and get an aisle-by-aisle shopping list.
              </p>
            </div>
            <div className="shrink-0">
              <TryItButton variant="banner">Try it free</TryItButton>
            </div>
          </div>
        </section>

        {/* Related Recipes (Internal Linking for SEO) */}
        <section className="mt-12">
          <div className="mb-4 flex items-center justify-between border-b-2 border-dashed border-line pb-3">
            <h2 className="font-display text-2xl font-bold">More {recipe.cuisine} &amp; {recipe.mealType} ideas</h2>
            <Link href="/recipes" className="inline-flex items-center gap-1 font-mono text-xs font-bold text-leaf-700 hover:underline">
              Browse all {PUBLIC_RECIPES.length}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((r) => (
              <Link key={r.id} href={`/recipes/${r.id}`} className="card-ledger card-interactive flex flex-col p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-2xl">{r.emoji}</span>
                  <span className="badge-gray">{r.cuisine}</span>
                </div>
                <h3 className="mt-2.5 font-display text-base font-bold text-ink">{r.name}</h3>
                <p className="mt-1 line-clamp-2 flex-1 text-xs text-ink-soft">{r.description}</p>
                <div className="mt-3 flex items-center justify-between border-t border-dashed border-line pt-2.5 font-mono text-[11px] font-bold tabular-nums text-ink-soft">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-leaf-700" />{r.timeLabel}
                  </span>
                  <span>{r.macrosPerServing.calories} kcal · {r.macrosPerServing.proteinG}g P</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>

      <SiteFooter />
    </main>
  );
}