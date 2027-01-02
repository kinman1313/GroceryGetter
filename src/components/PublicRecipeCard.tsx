"use client";
import { useState } from "react";
import { Clock, Users, Flame, Check, RotateCcw, UtensilsCrossed, Minus, Plus } from "lucide-react";
import type { PublicRecipe } from "@/lib/public-recipes";
import { fmtRecipeQty } from "@/lib/recipe-display";
import { hapticTick } from "@/lib/haptics";
import { BrandMark } from "./Brand";
import { Stamp, cn } from "./ui";

const COMPLEXITY_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: "Keep It Foolproof",
  2: "Everyday Home Cook",
  3: "Confident Cook",
  4: "Weekend Challenge",
};

export function PublicRecipeCard({ recipe }: { recipe: PublicRecipe }) {
  const [servings, setServings] = useState(recipe.servings);
  const [checkedIngs, setCheckedIngs] = useState<Record<string, boolean>>({});
  const [doneSteps, setDoneSteps] = useState<Record<number, boolean>>({});

  const scale = servings / Math.max(1, recipe.servings);
  const ingTotal = recipe.ingredients.length;
  const stepTotal = recipe.instructions.length;
  const checkedCount = recipe.ingredients.filter((i, idx) => checkedIngs[`${i.id}:${idx}`]).length;
  const doneStepCount = recipe.instructions.filter((_, n) => doneSteps[n]).length;
  const ingPct = ingTotal ? Math.round((checkedCount / ingTotal) * 100) : 0;
  const stepPct = stepTotal ? Math.round((doneStepCount / stepTotal) * 100) : 0;
  const allPrepped = ingTotal > 0 && checkedCount === ingTotal;
  const allDone = stepTotal > 0 && doneStepCount === stepTotal;
  const hasEdits = checkedCount > 0 || doneStepCount > 0 || servings !== recipe.servings;

  const toggleIng = (key: string) => {
    const next = !checkedIngs[key];
    const nextCount = checkedCount + (next ? 1 : -1);
    hapticTick(next && nextCount === ingTotal ? [12, 35, 16] : 10);
    setCheckedIngs((cur) => ({ ...cur, [key]: next }));
  };

  const toggleStep = (n: number) => {
    const next = !doneSteps[n];
    const nextCount = doneStepCount + (next ? 1 : -1);
    hapticTick(next && nextCount === stepTotal ? [12, 35, 16] : 10);
    setDoneSteps((cur) => ({ ...cur, [n]: next }));
  };

  const reset = () => {
    hapticTick(8);
    setServings(recipe.servings);
    setCheckedIngs({});
    setDoneSteps({});
  };

  return (
    <div className="space-y-6">
      {/* Heirloom Kitchen Index Card Header */}
      <article className="index-card overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line pb-3.5">
            <div className="inline-flex items-center gap-2">
              <BrandMark size={24} className="p-[1px] ring-1" />
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-citrus-600">
                Kitchen Index Card · {recipe.cuisine} · {recipe.mealType}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge-amber">{COMPLEXITY_LABELS[recipe.complexity]}</span>
              {hasEdits && (
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] font-bold text-ink-soft hover:text-ink"
                >
                  <RotateCcw className="h-3 w-3" />Reset
                </button>
              )}
            </div>
          </div>

          <div className="mt-5 flex items-start gap-4">
            <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl border border-line-strong/70 bg-surface-2 text-4xl shadow-xs">
              {recipe.emoji}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                {recipe.name}
              </h1>
              <p className="mt-2 text-base leading-relaxed text-ink-soft">{recipe.description}</p>
            </div>
          </div>

          {/* Timing & Servings Strip */}
          <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-2.5">
              <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                <Clock className="h-3 w-3 text-leaf-700" />Total Time
              </div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums">{recipe.timeLabel}</div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-2.5">
              <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                <UtensilsCrossed className="h-3 w-3 text-leaf-700" />Prep
              </div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums">{recipe.prepMinutes} min</div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-2.5">
              <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                <Flame className="h-3 w-3 text-citrus-600" />Cook
              </div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums">{recipe.cookMinutes} min</div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 px-3.5 py-2">
              <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                <Users className="h-3 w-3 text-leaf-700" />Servings
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <button
                  type="button"
                  aria-label="Decrease servings"
                  onClick={() => { hapticTick(8); setServings((s) => Math.max(1, s - 1)); }}
                  className="grid h-6 w-6 cursor-pointer place-items-center rounded-md border border-line-strong bg-surface text-ink hover:bg-paper-2"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="font-mono text-base font-bold tabular-nums">{servings}</span>
                <button
                  type="button"
                  aria-label="Increase servings"
                  onClick={() => { hapticTick(8); setServings((s) => Math.min(24, s + 1)); }}
                  className="grid h-6 w-6 cursor-pointer place-items-center rounded-md border border-line-strong bg-surface text-ink hover:bg-paper-2"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          {/* Per-Serving Macro Ledger */}
          <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl border border-dashed border-line-strong/80 bg-surface-2/70 p-3 text-center">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">Calories</div>
              <div className="font-mono text-base font-bold tabular-nums text-ink">{recipe.macrosPerServing.calories}</div>
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">Protein</div>
              <div className="font-mono text-base font-bold tabular-nums text-leaf-700">{recipe.macrosPerServing.proteinG}g</div>
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">Carbs</div>
              <div className="font-mono text-base font-bold tabular-nums text-ink">{recipe.macrosPerServing.carbsG}g</div>
            </div>
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">Fat</div>
              <div className="font-mono text-base font-bold tabular-nums text-ink">{recipe.macrosPerServing.fatG}g</div>
            </div>
          </div>

          {recipe.dietTags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {recipe.dietTags.map((t) => (
                <span key={t} className="badge-green">
                  {t.replace(/_/g, " ")}
                </span>
              ))}
            </div>
          )}
        </div>
      </article>

      {/* Ingredients & Method */}
      <div className="grid gap-6 md:grid-cols-[1fr_1.35fr]">
        <section className="card-ledger overflow-hidden">
          <div className="h-[3px] w-full bg-paper-2" aria-hidden>
            <div className="ribbon-fill h-full" style={{ width: `${ingPct}%` }} />
          </div>
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-dashed border-line pb-3">
              <h2 className="font-display text-xl font-bold">Ingredients</h2>
              {allPrepped ? (
                <Stamp tone="green" className="stamp-in py-0.5 text-[10px]">
                  Ready to cook ✓
                </Stamp>
              ) : (
                <span className="font-mono text-xs font-bold tabular-nums text-leaf-700">
                  {checkedCount} of {ingTotal} prepped
                </span>
              )}
            </div>
            <p className="mt-2 font-mono text-[11px] text-ink-soft">
              Tap items to check them off as you prep or shop.
            </p>
            <ul className="mt-3 divide-y divide-dashed divide-line/80 text-sm">
              {recipe.ingredients.map((ing, idx) => {
                const key = `${ing.id}:${idx}`;
                const checked = Boolean(checkedIngs[key]);
                return (
                  <li key={key}>
                    <button
                      type="button"
                      aria-pressed={checked}
                      onClick={() => toggleIng(key)}
                      className={cn(
                        "flex w-full cursor-pointer items-baseline gap-2.5 py-2.5 text-left transition hover:bg-paper-2/40",
                        checked && "opacity-60",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border transition",
                          checked ? "border-leaf-600 bg-leaf-600 text-on-accent" : "border-line-strong bg-surface",
                        )}
                      >
                        {checked && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                      <span className="min-w-0">
                        <span className={cn("ink-strike font-medium text-ink", checked && "ink-strike-done text-ink-soft")}>
                          {ing.name}
                        </span>
                        {ing.optional && <span className="text-xs text-ink-soft"> (optional)</span>}
                        {ing.note && <span className="text-xs text-ink-soft"> · {ing.note}</span>}
                      </span>
                      <span className="ledger-leader mx-1 hidden flex-1 sm:block" aria-hidden />
                      <span className="ml-auto shrink-0 font-mono text-xs font-bold tabular-nums text-ink-soft">
                        {fmtRecipeQty(Math.round(ing.qty * scale * 100) / 100, ing.baseUnit, ing.id)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className="card-ledger overflow-hidden">
          <div className="h-[3px] w-full bg-paper-2" aria-hidden>
            <div className="ribbon-fill h-full" style={{ width: `${stepPct}%` }} />
          </div>
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-dashed border-line pb-3">
              <h2 className="font-display text-xl font-bold">Instructions</h2>
              {allDone ? (
                <Stamp tone="green" className="stamp-in py-0.5 text-[10px]">
                  Dish complete ✓
                </Stamp>
              ) : (
                <span className="font-mono text-xs font-bold tabular-nums text-ink-soft">
                  {doneStepCount} of {stepTotal} steps
                </span>
              )}
            </div>
            <ol className="mt-4 space-y-3">
              {recipe.instructions.map((stepText, n) => {
                const done = Boolean(doneSteps[n]);
                return (
                  <li key={n}>
                    <button
                      type="button"
                      aria-pressed={done}
                      onClick={() => toggleStep(n)}
                      className={cn(
                        "flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left text-sm leading-relaxed transition",
                        done
                          ? "border-leaf-500/35 bg-leaf-50/55 text-ink-soft"
                          : "border-line bg-surface-2/65 text-ink hover:border-line-strong hover:bg-surface-2",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border font-mono text-[11px] font-bold tabular-nums transition",
                          done ? "border-leaf-600 bg-leaf-600 text-on-accent" : "border-brass bg-citrus-100 text-citrus-600",
                        )}
                      >
                        {done ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : String(n + 1).padStart(2, "0")}
                      </span>
                      <span className="flex-1">
                        <span className={cn("ink-strike", done && "ink-strike-done")}>{stepText}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}