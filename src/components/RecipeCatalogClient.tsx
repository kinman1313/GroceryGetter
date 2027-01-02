"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Clock, Sparkles, X } from "lucide-react";
import type { CatalogRecipe } from "@/lib/public-recipes";
import { RECIPE_PAGE_SIZE } from "@/lib/public-recipes";
import { COOKING_STYLE_OPTIONS, type CookingStyleId } from "@/lib/planner/cooking-prefs";
import { DIET_CATEGORIES, MEAL_CATEGORIES } from "@/lib/site";
import { cn } from "./ui";

const MEALS = [
  { id: "all", label: "All Meals" },
  { id: "dinner", label: "Dinners" },
  { id: "lunch", label: "Lunches" },
  { id: "breakfast", label: "Breakfasts" },
  { id: "snack", label: "Snacks" },
] as const;

const DIET_FILTERS = [
  { id: "high_protein", label: "High Protein" },
  { id: "quick", label: "30 Min or Less" },
  { id: "vegetarian", label: "Vegetarian" },
  { id: "vegan", label: "Vegan" },
  { id: "gluten_free", label: "Gluten-Free" },
  { id: "dairy_free", label: "Dairy-Free" },
] as const;

export function RecipeCatalogClient({
  recipes,
  initialMeal = "all",
  initialDiet = null,
}: {
  recipes: CatalogRecipe[];
  initialMeal?: (typeof MEALS)[number]["id"];
  initialDiet?: string | null;
}) {
  const [query, setQuery] = useState("");
  const [meal, setMeal] = useState<(typeof MEALS)[number]["id"]>(initialMeal);
  const [style, setStyle] = useState<CookingStyleId | "all">("all");
  const [diet, setDiet] = useState<string | null>(initialDiet);
  const [foolproofOnly, setFoolproofOnly] = useState(false);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes.filter((r) => {
      if (meal !== "all" && r.mealType !== meal) return false;
      if (style !== "all" && !r.styles.includes(style)) return false;
      if (diet && !r.dietTags.includes(diet)) return false;
      if (foolproofOnly && r.complexity > 1) return false;
      if (q) {
        const hay = `${r.name} ${r.description} ${r.cuisine} ${r.ingredientNames.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recipes, query, meal, style, diet, foolproofOnly]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / RECIPE_PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * RECIPE_PAGE_SIZE, safePage * RECIPE_PAGE_SIZE);

  const hasFilters = query.trim() !== "" || meal !== "all" || style !== "all" || diet !== null || foolproofOnly;

  const clearAll = () => {
    setQuery("");
    setMeal("all");
    setStyle("all");
    setDiet(null);
    setFoolproofOnly(false);
    setPage(1);
  };

  const changeMeal = (id: (typeof MEALS)[number]["id"]) => {
    setMeal(id);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        {MEAL_CATEGORIES.map((c) => (
          <Link key={c.slug} href={`/recipes/meals/${c.slug}`} className="chip text-[11px]">
            {c.label}
          </Link>
        ))}
        {DIET_CATEGORIES.map((c) => (
          <Link key={c.slug} href={`/recipes/diets/${c.slug}`} className="chip text-[11px]">
            {c.label}
          </Link>
        ))}
      </div>

      <div className="card overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search recipes, cuisines, or sale ingredients (e.g. chicken thighs, lentils, salmon)…"
                aria-label="Search recipes"
                className="input pl-10"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setFoolproofOnly((v) => !v);
                setPage(1);
              }}
              aria-pressed={foolproofOnly}
              className={cn("chip shrink-0 gap-1.5 px-4 py-2", foolproofOnly && "chip-on")}
            >
              <Sparkles className="h-3.5 w-3.5 text-citrus-600" />
              Keep It Foolproof
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-dashed border-line pt-3.5">
            {MEALS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => changeMeal(m.id)}
                className={cn("chip font-mono text-[11px] uppercase tracking-wider", meal === m.id && "chip-on")}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-dashed border-line pt-3.5">
            <button
              type="button"
              onClick={() => {
                setStyle("all");
                setPage(1);
              }}
              className={cn("chip", style === "all" && "chip-on")}
            >
              All Styles
            </button>
            {COOKING_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setStyle(style === opt.id ? "all" : opt.id);
                  setPage(1);
                }}
                className={cn("chip", style === opt.id && "chip-on")}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-line pt-3.5">
            <div className="flex flex-wrap gap-1.5">
              {DIET_FILTERS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setDiet(diet === d.id ? null : d.id);
                    setPage(1);
                  }}
                  className={cn("chip text-[11px]", diet === d.id && "chip-on")}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 font-mono text-xs font-bold tabular-nums text-ink-soft">
              <span>Showing {visible.length} of {filtered.length}</span>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="inline-flex cursor-pointer items-center gap-1 text-leaf-700 underline underline-offset-2"
                >
                  <X className="h-3 w-3" />Reset
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="ticket-edge p-10 text-center">
          <p className="font-display text-lg font-bold">No recipes match those filters</p>
          <p className="mt-1 text-sm text-ink-soft">Try clearing a filter or searching for a broader ingredient.</p>
          <button type="button" onClick={clearAll} className="btn-secondary btn-sm mt-4">
            Show all {recipes.length} recipes
          </button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((r) => (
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
              <button type="button" className="btn-secondary btn-sm" disabled={safePage <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </button>
              <span className="font-mono text-xs font-bold tabular-nums text-ink-soft">
                Page {safePage} of {pageCount}
              </span>
              <button type="button" className="btn-secondary btn-sm" disabled={safePage >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
