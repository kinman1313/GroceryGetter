"use client";
import { Check } from "lucide-react";
import {
  COOKING_STYLE_OPTIONS,
  COOKING_SKILL_OPTIONS,
  ADVENTUROUSNESS_OPTIONS,
  type CookingSkill,
  type Adventurousness,
} from "@/lib/planner/cooking-prefs";
import { cn } from "./ui";

export type CookingPrefsValue = {
  cuisinePrefs: string[];
  cookingSkill: CookingSkill;
  adventurousness: Adventurousness;
};

export function CookingPreferencesFields({
  value,
  onChange,
  compact = false,
}: {
  value: CookingPrefsValue;
  onChange: (next: CookingPrefsValue) => void;
  compact?: boolean;
}) {
  const toggleStyle = (id: string) => {
    const has = value.cuisinePrefs.includes(id);
    const next = has ? value.cuisinePrefs.filter((x) => x !== id) : [...value.cuisinePrefs, id];
    onChange({ ...value, cuisinePrefs: next });
  };

  return (
    <div className={cn("space-y-6", compact && "space-y-5")}>
      {/* Dimension 1: Favorite Cooking Styles */}
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label className="label mb-0">What&apos;s usually cooking at your house?</label>
          {value.cuisinePrefs.length > 0 ? (
            <button
              type="button"
              onClick={() => onChange({ ...value, cuisinePrefs: [] })}
              className="text-xs font-semibold text-ink-soft hover:text-ink hover:underline"
            >
              Clear ({value.cuisinePrefs.length} selected)
            </button>
          ) : (
            <span className="text-xs text-ink-soft">Leave blank for anything goes</span>
          )}
        </div>
        <p className="mt-1 text-xs text-ink-soft">
          Choose the styles of food your household enjoys. We&apos;ll prioritize these while still chasing the best weekly deals.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {COOKING_STYLE_OPTIONS.map((style) => {
            const on = value.cuisinePrefs.includes(style.id);
            return (
              <button
                key={style.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggleStyle(style.id)}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition",
                  on
                    ? "border-leaf-600 bg-leaf-50 text-leaf-900 shadow-xs"
                    : "border-line bg-surface-2 hover:border-line-strong hover:bg-paper-2/60",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border",
                    on ? "border-leaf-600 bg-leaf-600 text-on-accent" : "border-line-strong bg-surface",
                  )}
                >
                  {on && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-snug">{style.label}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-ink-soft">{style.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dimension 2: Kitchen Comfort Level */}
      <div>
        <label className="label">What&apos;s your comfort level in the kitchen?</label>
        <div role="radiogroup" aria-label="Kitchen comfort level" className="mt-2 grid gap-2 sm:grid-cols-2">
          {COOKING_SKILL_OPTIONS.map((opt) => {
            const on = value.cookingSkill === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange({ ...value, cookingSkill: opt.id })}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left transition",
                  on
                    ? "border-leaf-600 bg-leaf-50 text-leaf-900 ring-1 ring-leaf-600/20"
                    : "border-line bg-surface-2 hover:border-line-strong hover:bg-paper-2/60",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border-2",
                    on ? "border-leaf-600" : "border-line-strong",
                  )}
                >
                  {on && <span className="h-2 w-2 rounded-full bg-leaf-600" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-snug">{opt.label}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-ink-soft">{opt.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dimension 3: Adventurousness */}
      <div>
        <label className="label">How adventurous should we be?</label>
        <div role="radiogroup" aria-label="How adventurous should we be" className="mt-2 grid gap-2 sm:grid-cols-3">
          {ADVENTUROUSNESS_OPTIONS.map((opt) => {
            const on = value.adventurousness === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange({ ...value, adventurousness: opt.id })}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left transition",
                  on
                    ? "border-leaf-600 bg-leaf-50 text-leaf-900 ring-1 ring-leaf-600/20"
                    : "border-line bg-surface-2 hover:border-line-strong hover:bg-paper-2/60",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border-2",
                    on ? "border-leaf-600" : "border-line-strong",
                  )}
                >
                  {on && <span className="h-2 w-2 rounded-full bg-leaf-600" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold leading-snug">{opt.label}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-ink-soft">{opt.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}