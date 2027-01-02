"use client";
import { useEffect, useState } from "react";
import { Clock, Users, Flame, Check, RotateCcw, UtensilsCrossed, Minus, Plus } from "lucide-react";
import type { Recipe, RecipeIngredient, CanonicalProduct } from "@/db/schema";
import { api, fmtServings } from "@/lib/client";
import { hapticTick } from "@/lib/haptics";
import { Spinner, Alert, Stamp, cn } from "./ui";
import { BrandMark } from "./Brand";
import { fmtRecipeQty, recipeTimeLabel } from "@/lib/recipe-display";

type Data = { recipe: Recipe & { restLabel?: string | null; restMinutes?: number }; ingredients: (RecipeIngredient & { product: CanonicalProduct })[] };

const HIDDEN_TAGS = new Set(["poultry", "beef", "pork", "fish", "red_meat", "dairy", "egg", "nuts", "soy", "gluten"]);

export function RecipeDetail({ id, servings }: { id: string; servings?: number }) {
  const [state, setState] = useState<{ id: string; data: Data | null; error: string | null }>({ id, data: null, error: null });
  const [checkedIngs, setCheckedIngs] = useState<Record<string, boolean>>({});
  const [doneSteps, setDoneSteps] = useState<Record<string, boolean>>({});
  const [customServings, setCustomServings] = useState<{ id: string; value: number } | null>(null);

  useEffect(() => {
    let live = true;
    api<Data>(`/api/recipes/${id}`)
      .then((d) => {
        if (live) setState({ id, data: d, error: null });
      })
      .catch((e) => {
        if (live) setState({ id, data: null, error: e.message });
      });
    return () => {
      live = false;
    };
  }, [id]);

  const data = state.id === id ? state.data : null;
  const error = state.id === id ? state.error : null;
  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12 text-ink-soft">
        <Spinner className="h-6 w-6 text-leaf-700" />
        <span className="font-mono text-xs uppercase tracking-widest">Pulling recipe card…</span>
      </div>
    );
  }

  const { recipe, ingredients } = data;
  const defaultServings = servings ?? recipe.servings;
  const activeServings = customServings?.id === id ? customServings.value : defaultServings;
  const scale = activeServings / Math.max(1, recipe.servings);
  const totalMin = recipeTimeLabel({ prepMinutes: recipe.prepMinutes, cookMinutes: recipe.cookMinutes, restLabel: recipe.restLabel });

  const ingKey = (ingId: string) => `${id}:${ingId}`;
  const stepKey = (idx: number) => `${id}:step:${idx}`;

  const ingTotal = ingredients.length;
  const stepTotal = recipe.instructions.length;
  const checkedCount = ingredients.filter((i) => checkedIngs[ingKey(i.id)]).length;
  const doneStepCount = recipe.instructions.filter((_, n) => doneSteps[stepKey(n)]).length;
  const ingPct = ingTotal ? Math.round((checkedCount / ingTotal) * 100) : 0;
  const stepPct = stepTotal ? Math.round((doneStepCount / stepTotal) * 100) : 0;
  const allPrepped = ingTotal > 0 && checkedCount === ingTotal;
  const allDone = stepTotal > 0 && doneStepCount === stepTotal;

  const toggleIng = (ingId: string) => {
    const key = ingKey(ingId);
    const next = !checkedIngs[key];
    const nextCount = checkedCount + (next ? 1 : -1);
    hapticTick(next && nextCount === ingTotal ? [12, 35, 16] : 10);
    setCheckedIngs((cur) => ({ ...cur, [key]: next }));
  };

  const toggleStep = (n: number) => {
    const key = stepKey(n);
    const next = !doneSteps[key];
    const nextCount = doneStepCount + (next ? 1 : -1);
    hapticTick(next && nextCount === stepTotal ? [12, 35, 16] : 10);
    setDoneSteps((cur) => ({ ...cur, [key]: next }));
  };

  const resetProgress = () => {
    hapticTick(8);
    setCheckedIngs({});
    setDoneSteps({});
    setCustomServings(null);
  };

  const visibleTags = recipe.dietTags.filter((t) => !HIDDEN_TAGS.has(t));

  return (
    <div className="fade-up space-y-5">
      {/* Heirloom Kitchen Index Card Header */}
      <div className="index-card overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line pb-3">
            <div className="inline-flex items-center gap-2">
              <BrandMark size={24} className="p-[1px] ring-1" />
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-citrus-600">
                Kitchen Index Card · {recipe.cuisine}
              </span>
            </div>
            {(checkedCount > 0 || doneStepCount > 0 || customServings?.id === id) && (
              <button
                type="button"
                onClick={resetProgress}
                className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] font-bold text-ink-soft hover:text-ink"
              >
                <RotateCcw className="h-3 w-3" />Reset card
              </button>
            )}
          </div>

          <div className="mt-4 flex items-start gap-4">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-line-strong/70 bg-surface-2 text-3xl shadow-xs">
              {recipe.emoji}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">
                {recipe.name}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{recipe.description}</p>
            </div>
          </div>

          {/* Monospace Telemetry Bar + Live Servings Scaler */}
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface-2 px-3 py-2.5">
              <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                <Clock className="h-3 w-3 text-leaf-700" />Total
              </div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums">{totalMin}</div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 px-3 py-2.5">
              <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                <UtensilsCrossed className="h-3 w-3 text-leaf-700" />Prep
              </div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums">{recipe.prepMinutes} min</div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 px-3 py-2.5">
              <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                <Flame className="h-3 w-3 text-citrus-600" />Cook
              </div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums">{recipe.cookMinutes} min</div>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 px-3 py-2">
              <div className="flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                <Users className="h-3 w-3 text-leaf-700" />Servings
              </div>
              <div className="mt-0.5 flex items-center justify-between gap-1">
                <button
                  type="button"
                  aria-label="Decrease servings"
                  onClick={() => { hapticTick(8); setCustomServings({ id, value: Math.max(1, Math.round((activeServings - 1) * 2) / 2) }); }}
                  className="grid h-6 w-6 cursor-pointer place-items-center rounded-md border border-line-strong bg-surface text-ink hover:bg-paper-2"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <span className="font-mono text-base font-bold tabular-nums">{fmtServings(activeServings)}</span>
                <button
                  type="button"
                  aria-label="Increase servings"
                  onClick={() => { hapticTick(8); setCustomServings({ id, value: Math.min(24, Math.round((activeServings + 1) * 2) / 2) }); }}
                  className="grid h-6 w-6 cursor-pointer place-items-center rounded-md border border-line-strong bg-surface text-ink hover:bg-paper-2"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          {visibleTags.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {visibleTags.map((t) => (
                <span key={t} className="badge-green">
                  {t.replace(/_/g, " ")}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Two-Column Ruled Ledger: Ingredients + Method */}
      <div className="grid gap-5 md:grid-cols-[1fr_1.35fr]">
        {/* Interactive Ingredients Checklist */}
        <section className="card-ledger overflow-hidden">
          <div className="h-[3px] w-full bg-paper-2" aria-hidden>
            <div className="ribbon-fill h-full" style={{ width: `${ingPct}%` }} />
          </div>
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-dashed border-line pb-2.5">
              <h4 className="font-display text-base font-bold">Ingredients</h4>
              {allPrepped ? (
                <Stamp tone="green" className="stamp-in py-0.5 text-[10px]">
                  Ready to cook ✓
                </Stamp>
              ) : (
                <span className="font-mono text-[11px] font-bold tabular-nums text-leaf-700">
                  {checkedCount} of {ingTotal} prepped
                </span>
              )}
            </div>
            <p className="mt-2 font-mono text-[10.5px] text-ink-soft">
              Tap items to check them off on your counter.
            </p>
            <ul className="mt-3 divide-y divide-dashed divide-line/80 text-sm">
              {ingredients.map((ing) => {
                const checked = Boolean(checkedIngs[ingKey(ing.id)]);
                return (
                  <li key={ing.id}>
                    <button
                      type="button"
                      aria-pressed={checked}
                      onClick={() => toggleIng(ing.id)}
                      className={cn(
                        "flex w-full cursor-pointer items-baseline gap-2.5 py-2.5 text-left transition hover:bg-paper-2/40",
                        checked && "opacity-60",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border transition",
                          checked
                            ? "border-leaf-600 bg-leaf-600 text-on-accent"
                            : "border-line-strong bg-surface",
                        )}
                      >
                        {checked && <Check className="h-3 w-3 stroke-[3]" />}
                      </span>
                      <span className="min-w-0">
                        <span className={cn("ink-strike font-medium text-ink", checked && "ink-strike-done text-ink-soft")}>
                          {ing.product.name.split("(")[0].trim()}
                        </span>
                        {ing.optional && <span className="text-xs text-ink-soft"> (optional)</span>}
                        {ing.note && <span className="text-xs text-ink-soft"> · {ing.note}</span>}
                      </span>
                      <span className="ledger-leader mx-1 hidden flex-1 sm:block" aria-hidden />
                      <span className="ml-auto shrink-0 font-mono text-xs font-bold tabular-nums text-ink-soft">
                        {fmtRecipeQty(Math.round(ing.qty * scale * 100) / 100, ing.product.baseUnit, ing.canonicalId)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* Interactive Step-by-Step Method Rail */}
        <section className="card-ledger overflow-hidden">
          <div className="h-[3px] w-full bg-paper-2" aria-hidden>
            <div className="ribbon-fill h-full" style={{ width: `${stepPct}%` }} />
          </div>
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-dashed border-line pb-2.5">
              <h4 className="font-display text-base font-bold">Method</h4>
              {allDone ? (
                <Stamp tone="green" className="stamp-in py-0.5 text-[10px]">
                  Dish complete ✓
                </Stamp>
              ) : (
                <span className="font-mono text-[11px] font-bold tabular-nums text-ink-soft">
                  {doneStepCount} of {stepTotal} steps
                </span>
              )}
            </div>
            <ol className="mt-3.5 space-y-3">
              {recipe.instructions.map((stepText, n) => {
                const done = Boolean(doneSteps[stepKey(n)]);
                return (
                  <li key={n}>
                    <button
                      type="button"
                      aria-pressed={done}
                      onClick={() => toggleStep(n)}
                      className={cn(
                        "flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left text-sm leading-relaxed transition",
                        done
                          ? "border-leaf-500/35 bg-leaf-50/55 text-ink-soft"
                          : "border-line bg-surface-2/65 text-ink hover:border-line-strong hover:bg-surface-2",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border font-mono text-[11px] font-bold tabular-nums transition",
                          done
                            ? "border-leaf-600 bg-leaf-600 text-on-accent"
                            : "border-brass bg-citrus-100 text-citrus-600",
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