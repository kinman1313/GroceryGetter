"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Clock, Sparkles, X } from "lucide-react";
import {
  DIET_FILTERS,
  MEAL_FILTERS,
  catalogHref,
  dietFilterHref,
  mealFilterHref,
  mealCategoryPath,
  type CatalogLock,
  type CatalogQuery,
  type CatalogRecipe,
} from "@/lib/recipe-catalog";
import { COOKING_STYLE_OPTIONS } from "@/lib/planner/cooking-prefs";
import { DIET_CATEGORIES, MEAL_CATEGORIES } from "@/lib/site";
import { cn } from "./ui";

export function RecipeCatalogClient({
  recipes,
  query,
  lock = {},
  total,
  pageCount,
  libraryCount,
}: {
  recipes: CatalogRecipe[];
  query: CatalogQuery;
  lock?: CatalogLock;
  total: number;
  pageCount: number;
  libraryCount: number;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(query.q);
  const pathname = lock.meal ? mealCategoryPath(lock.meal) : lock.diet ? (dietPath(lock.diet) ?? "/recipes") : "/recipes";
  const hasFilters = Boolean(query.q || (!lock.meal && query.meal !== "all") || query.style !== "all" || (!lock.diet && query.diet) || query.foolproof);

  const go = (next: Partial<CatalogQuery>) => {
    router.push(catalogHref(pathname, { ...query, ...next, page: next.page ?? 1 }, lock));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {MEAL_CATEGORIES.map((c) => (
          <Link key={c.slug} href={mealFilterHref(c.mealType, query)} className={cn("chip text-[11px]", query.meal === c.mealType && "chip-on")}>
            {c.label}
          </Link>
        ))}
        {DIET_CATEGORIES.map((c) => (
          <Link key={c.slug} href={dietFilterHref(c.tag, query, lock)} className={cn("chip text-[11px]", query.diet === c.tag && "chip-on")}>
            {c.label}
          </Link>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="space-y-4 p-4 sm:p-6">
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
            onSubmit={(e) => {
              e.preventDefault();
              go({ q: draft.trim() });
            }}
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
              <input
                type="search"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Search recipes, cuisines, or sale ingredients (e.g. chicken thighs, lentils, salmon)…"
                aria-label="Search recipes"
                className="input pl-10"
              />
            </div>
            <button type="submit" className="btn-secondary btn-sm shrink-0">Search</button>
            <Link
              href={catalogHref(pathname, { ...query, foolproof: !query.foolproof, page: 1 }, lock)}
              aria-pressed={query.foolproof}
              className={cn("chip shrink-0 gap-1.5 px-4 py-2", query.foolproof && "chip-on")}
            >
              <Sparkles className="h-3.5 w-3.5 text-citrus-600" />
              Keep It Foolproof
            </Link>
          </form>

          <div className="flex flex-wrap gap-1.5 border-t border-dashed border-line pt-3.5">
            {MEAL_FILTERS.map((m) => (
              <Link
                key={m.id}
                href={mealFilterHref(m.id, query)}
                className={cn("chip font-mono text-[11px] uppercase tracking-wider", query.meal === m.id && "chip-on")}
              >
                {m.label}
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-dashed border-line pt-3.5">
            <Link
              href={catalogHref(pathname, { ...query, style: "all", page: 1 }, lock)}
              className={cn("chip", query.style === "all" && "chip-on")}
            >
              All Styles
            </Link>
            {COOKING_STYLE_OPTIONS.map((opt) => (
              <Link
                key={opt.id}
                href={catalogHref(pathname, { ...query, style: query.style === opt.id ? "all" : opt.id, page: 1 }, lock)}
                className={cn("chip", query.style === opt.id && "chip-on")}
              >
                {opt.label}
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line pt-3.5">
            <div className="flex flex-wrap gap-1.5">
              {DIET_FILTERS.map((d) => (
                <Link
                  key={d.id}
                  href={dietFilterHref(d.id, query, lock)}
                  className={cn("chip text-[11px]", query.diet === d.id && "chip-on")}
                >
                  {d.label}
                </Link>
              ))}
            </div>
            <div className="flex items-center gap-2 font-mono text-xs font-bold tabular-nums text-ink-soft">
              <span>Showing {recipes.length} of {total}</span>
              {hasFilters && (
                <Link
                  href={catalogHref(pathname, { q: "", meal: lock.meal ?? "all", style: "all", diet: lock.diet ?? null, foolproof: false, page: 1 }, lock)}
                  className="inline-flex items-center gap-1 text-leaf-700 underline underline-offset-2"
                >
                  <X className="h-3 w-3" />Reset
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {recipes.length === 0 ? (
        <div className="ticket-edge p-10 text-center">
          <p className="font-display text-lg font-bold">No recipes match those filters</p>
          <p className="mt-1 text-sm text-ink-soft">Try a broader search, or open the full library.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href={catalogHref(pathname, { q: "", meal: lock.meal ?? "all", style: "all", diet: lock.diet ?? null, foolproof: false, page: 1 }, lock)} className="btn-secondary btn-sm">
              Clear filters
            </Link>
            <Link href="/recipes" className="btn-secondary btn-sm">
              Show all {libraryCount} recipes
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recipes.map((r) => (
              <Link
                key={r.id}
                href={`/recipes/${r.id}`}
                className="card-ledger card-interactive flex flex-col p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-2xl">
                    {r.emoji}
                  </span>
                  <div className="flex flex-wrap justify-end gap-1">
                    <span className="badge-gray">{r.cuisine}</span>
                    {r.complexity === 1 && <span className="badge-amber">Foolproof</span>}
                  </div>
                </div>

                <h2 className="mt-3 font-display text-lg font-bold leading-snug text-ink">{r.name}</h2>
                <p className="mt-1.5 line-clamp-2 flex-1 text-xs leading-relaxed text-ink-soft">{r.description}</p>

                <div className="ledger-rule my-3.5" />

                <div className="flex items-center justify-between font-mono text-[11px] font-bold tabular-nums text-ink-soft">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-leaf-700" />
                    {r.timeLabel}
                  </span>
                  <span>{r.macrosPerServing.calories} kcal · {r.macrosPerServing.proteinG}g P</span>
                </div>
              </Link>
            ))}
          </div>
          {pageCount > 1 && (
            <div className="flex items-center justify-center gap-3">
              {query.page > 1 ? (
                <Link href={catalogHref(pathname, { ...query, page: query.page - 1 }, lock)} className="btn-secondary btn-sm">Previous</Link>
              ) : (
                <span className="btn-secondary btn-sm pointer-events-none opacity-50">Previous</span>
              )}
              <span className="font-mono text-xs font-bold tabular-nums text-ink-soft">
                Page {query.page} of {pageCount}
              </span>
              {query.page < pageCount ? (
                <Link href={catalogHref(pathname, { ...query, page: query.page + 1 }, lock)} className="btn-secondary btn-sm">Next</Link>
              ) : (
                <span className="btn-secondary btn-sm pointer-events-none opacity-50">Next</span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function dietPath(diet: string): string | null {
  const cat = DIET_CATEGORIES.find((c) => c.tag === diet);
  return cat ? `/recipes/diets/${cat.slug}` : null;
}
