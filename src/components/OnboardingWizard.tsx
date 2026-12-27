"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, MapPin, Users, Wallet, Salad, ChefHat, Dumbbell, Store, Radio } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { Alert, Spinner, cn } from "./ui";
import { CookingPreferencesFields } from "./CookingPreferencesFields";
import { DIET_OPTIONS, ALLERGEN_OPTIONS } from "@/data/recipes";
import { suggestMacros } from "@/lib/nutrition";
import type { Adventurousness, CookingSkill } from "@/lib/planner/cooking-prefs";
import type { Profile } from "@/db/schema";

const STEPS = ["Location", "Household", "Budget", "Diet", "Kitchen", "Macros", "Pantry"] as const;

export function OnboardingWizard({
  profile,
  quickPicks,
  startAfterZip = false,
}: {
  profile: Profile;
  quickPicks: { id: string; name: string }[];
  startAfterZip?: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState(startAfterZip && profile.zip ? 1 : 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zip, setZip] = useState(profile.zip ?? "");
  const [radius, setRadius] = useState(profile.radiusMiles);
  const [people, setPeople] = useState(profile.householdSize);
  const [meals, setMeals] = useState(profile.mealsPerDay);
  const [budget, setBudget] = useState(Math.round(profile.weeklyBudgetCents / 100));
  const [stores, setStores] = useState(profile.maxStores);
  const [prep, setPrep] = useState(profile.maxPrepMinutes);
  const [diet, setDiet] = useState<string[]>(profile.dietTags);
  const [allergens, setAllergens] = useState<string[]>(profile.allergens);
  const [dislikes, setDislikes] = useState(profile.dislikes.join(", "));
  const [cuisinePrefs, setCuisinePrefs] = useState<string[]>(profile.cuisinePrefs ?? []);
  const [cookingSkill, setCookingSkill] = useState<CookingSkill>(profile.cookingSkill ?? "everyday");
  const [adventurousness, setAdventurousness] = useState<Adventurousness>(profile.adventurousness ?? "mix");
  const [goal, setGoal] = useState<"maintain" | "lose" | "gain" | "high_protein">("maintain");
  const [macros, setMacros] = useState(profile.macroTargets ?? suggestMacros({ goal: "maintain" }));
  const [customMacros, setCustomMacros] = useState(Boolean(profile.macroTargets));
  const [pantry, setPantry] = useState<string[]>([]);
  const [scanning, setScanning] = useState<string | null>(null);

  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  async function saveStep(next: number) {
    setError(null);
    if (step === 0 && !/^\d{5}$/.test(zip)) {
      setError("Enter a 5-digit US ZIP code.");
      return;
    }
    setBusy(true);
    try {
      if (step === 0) {
        setScanning("Scanning every circular within " + radius + " miles…");
        await api("/api/profile", { method: "PUT", json: { zip, radiusMiles: radius } });
        setScanning(null);
      }
      if (step === 1) await api("/api/profile", { method: "PUT", json: { householdSize: people, mealsPerDay: meals } });
      if (step === 2) await api("/api/profile", { method: "PUT", json: { weeklyBudgetCents: budget * 100, maxStores: stores, maxPrepMinutes: prep } });
      if (step === 3) await api("/api/profile", { method: "PUT", json: { dietTags: diet, allergens, dislikes: dislikes.split(",").map((s) => s.trim()).filter(Boolean) } });
      if (step === 4) await api("/api/profile", { method: "PUT", json: { cuisinePrefs, cookingSkill, adventurousness } });
      if (step === 5) await api("/api/profile", { method: "PUT", json: { macroTargets: macros } });
      if (step === 6) {
        for (const id of pantry) {
          const q = quickPicks.find((p) => p.id === id)!;
          await api("/api/pantry", { method: "POST", json: { label: q.name, canonicalId: id } });
        }
        await api("/api/profile", { method: "PUT", json: { onboarded: true } });
        router.push("/app?welcome=1");
        router.refresh();
        return;
      }
      setStep(next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save. Try again.");
      setScanning(null);
    } finally {
      setBusy(false);
    }
  }

  const icons = [MapPin, Users, Wallet, Salad, ChefHat, Dumbbell, Store];
  const perPlate = (budget / Math.max(1, people * 7 * meals)).toFixed(2);

  return (
    <div className="card overflow-hidden">
      <div className="wood-trim" aria-hidden />

      {/* Ledger Step Rail */}
      <ol className="grid grid-cols-7 border-b border-line bg-paper-2/75 text-xs" aria-label="Setup steps">
        {STEPS.map((s, i) => {
          const Icon = icons[i];
          const active = i === step;
          const done = i < step;
          return (
            <li
              key={s}
              aria-current={active ? "step" : undefined}
              className={cn(
                "relative flex items-center justify-center gap-1.5 border-r border-line/60 px-2 py-3.5 font-mono text-[11px] font-bold uppercase tracking-wide last:border-r-0",
                active ? "bg-surface text-leaf-700" : done ? "bg-leaf-50/60 text-leaf-700" : "text-ink-soft/65",
              )}
            >
              {active && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-leaf-600" aria-hidden />}
              {done ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Icon className="h-3.5 w-3.5 shrink-0" />}
              <span className="hidden md:inline">{s}</span>
            </li>
          );
        })}
      </ol>

      <div className="p-6 sm:p-8">
        <div className="mb-5 flex items-center justify-between border-b border-dashed border-line pb-3">
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-ink-soft">
            Step 0{step + 1} of 0{STEPS.length} · {STEPS[step]}
          </span>
          <span className="font-mono text-[11px] font-bold tabular-nums text-leaf-700">
            {Math.round(((step + 1) / STEPS.length) * 100)}%
          </span>
        </div>

        {startAfterZip && zip && step > 0 && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-leaf-500/35 bg-leaf-50/75 px-3.5 py-2 text-xs text-leaf-900">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Radio className="h-3.5 w-3.5 shrink-0 text-leaf-700" />
              Scanning weekly circulars within <b className="font-mono">{radius} mi</b> of <b className="font-mono">{zip}</b> while you finish setup.
            </span>
            <button
              type="button"
              onClick={() => setStep(0)}
              className="cursor-pointer font-mono text-[11px] font-bold text-leaf-700 underline underline-offset-2 hover:text-leaf-900"
            >
              Change ZIP
            </button>
          </div>
        )}

        {error && <Alert tone="error" className="mb-5">{error}</Alert>}

        {step === 0 && (
          <section className="fade-up space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold">Where do you shop?</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                We pull the weekly ads of every grocery store within your radius and compare unit prices across all of them.
              </p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <label className="label">ZIP code</label>
                <input
                  className="input font-mono text-xl font-bold tracking-[0.22em] tabular-nums"
                  inputMode="numeric"
                  value={zip}
                  onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                  placeholder="60614"
                  autoFocus
                />
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <div className="flex items-center justify-between">
                  <label className="label mb-0">Radius: {radius} miles</label>
                  <span className="price-tag">{radius} mi</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={15}
                  value={radius}
                  onChange={(e) => setRadius(Number(e.target.value))}
                  className="mt-4 w-full accent-leaf-600"
                />
                <div className="mt-1 flex justify-between font-mono text-[10px] text-ink-soft">
                  <span>1 mi · walk</span>
                  <span>5 mi · typical</span>
                  <span>15 mi · wide</span>
                </div>
              </div>
            </div>
            {scanning && (
              <div role="status" className="ticket-edge space-y-2.5 p-4 text-sm">
                <div className="flex items-center gap-2.5 font-semibold text-leaf-900">
                  <Spinner className="text-leaf-600" />
                  <span>{scanning}</span>
                </div>
                <div className="flex flex-wrap gap-2 font-mono text-[11px] text-ink-soft">
                  <span className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2 py-0.5">
                    <Radio className="h-3 w-3 text-leaf-600" />Geocoding {zip}
                  </span>
                  <span className="rounded border border-line bg-surface px-2 py-0.5">Reading weekly flyers</span>
                  <span className="rounded border border-line bg-surface px-2 py-0.5">Normalizing ¢/oz</span>
                </div>
                <p className="text-xs text-ink-soft">First time for a ZIP takes ~10–20 s while we normalize local store ads.</p>
              </div>
            )}
          </section>
        )}

        {step === 1 && (
          <section className="fade-up space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold">Who are we feeding?</h2>
              <p className="mt-1.5 text-sm text-ink-soft">Portions, package rounding, and per-plate estimates scale automatically.</p>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <label className="label">People in the household</label>
                <div className="mt-2">
                  <Stepper value={people} min={1} max={12} onChange={setPeople} />
                </div>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <label className="label">Meals per day to plan</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[1, 2, 3, 4].map((m) => (
                    <button key={m} type="button" onClick={() => setMeals(m)} className={cn("chip", meals === m && "chip-on")}>
                      {m === 1 ? "Dinner" : m === 2 ? "Lunch + dinner" : m === 3 ? "3 meals" : "3 + snack"}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="fade-up space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold">Weekly grocery budget</h2>
              <p className="mt-1.5 text-sm text-ink-soft">Your planner builds every menu strictly around this number.</p>
            </div>
            <div className="rounded-xl border-2 border-line-strong/70 bg-surface-2 p-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="flex items-end gap-2">
                  <span className="font-mono text-3xl font-bold text-leaf-700">$</span>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="input max-w-[9rem] font-mono text-3xl font-bold tabular-nums"
                  />
                  <span className="pb-2 text-sm text-ink-soft">
                    per week for {people} {people === 1 ? "person" : "people"}
                  </span>
                </div>
                <span className="price-tag py-1 text-sm">${perPlate} / plate</span>
              </div>
              <input
                type="range"
                min={20}
                max={400}
                step={5}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="mt-4 w-full accent-leaf-600"
              />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <label className="label">Max stores per trip</label>
                <div className="mt-2 flex gap-2">
                  {[1, 2, 3].map((n) => (
                    <button key={n} type="button" onClick={() => setStores(n)} className={cn("chip px-4 font-mono", stores === n && "chip-on")}>
                      {n} {n === 1 ? "store" : "stores"}
                    </button>
                  ))}
                </div>
                <p className="mt-2.5 text-xs text-ink-soft">We only add a second store when it saves more than the drive costs.</p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-4">
                <div className="flex items-center justify-between">
                  <label className="label mb-0">Max cook time per meal: {prep} min</label>
                  <span className="badge-gray">{prep} min</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={120}
                  step={5}
                  value={prep}
                  onChange={(e) => setPrep(Number(e.target.value))}
                  className="mt-4 w-full accent-leaf-600"
                />
              </div>
            </div>
          </section>
        )}

        {step === 3 && (
          <section className="fade-up space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold">Diet and allergies</h2>
              <p className="mt-1.5 text-sm text-ink-soft">Allergens are enforced across every recipe, alternative, and ad match.</p>
            </div>
            <div>
              <label className="label">Eating style</label>
              <div className="flex flex-wrap gap-2">
                {DIET_OPTIONS.map((d) => (
                  <button key={d.id} type="button" onClick={() => toggle(diet, setDiet, d.id)} className={cn("chip", diet.includes(d.id) && "chip-on")}>
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Allergens to avoid</label>
              <div className="flex flex-wrap gap-2">
                {ALLERGEN_OPTIONS.map((d) => (
                  <button key={d.id} type="button" onClick={() => toggle(allergens, setAllergens, d.id)} className={cn("chip", allergens.includes(d.id) && "chip-on")}>
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Foods you won&apos;t eat (comma separated)</label>
              <input className="input" value={dislikes} onChange={(e) => setDislikes(e.target.value)} placeholder="mushrooms, tofu, cilantro" />
            </div>
          </section>
        )}

        {step === 4 && (
          <section className="fade-up space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold">Cooking preferences</h2>
              <p className="mt-1.5 text-sm text-ink-soft">
                Tell us what your household actually likes to eat and how simple you want recipes to be. All optional — you can tune this anytime in Settings.
              </p>
            </div>
            <CookingPreferencesFields
              compact
              value={{ cuisinePrefs, cookingSkill, adventurousness }}
              onChange={(next) => {
                setCuisinePrefs(next.cuisinePrefs);
                setCookingSkill(next.cookingSkill);
                setAdventurousness(next.adventurousness);
              }}
            />
          </section>
        )}

        {step === 5 && (
          <section className="fade-up space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold">Macro targets (per person, per day)</h2>
              <p className="mt-1.5 text-sm text-ink-soft">Pick a preset or dial in your exact daily targets.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {([
                ["maintain", "Maintain"],
                ["lose", "Lose fat"],
                ["gain", "Build muscle"],
                ["high_protein", "High protein"],
              ] as const).map(([g, l]) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setGoal(g);
                    setMacros(suggestMacros({ goal: g }));
                    setCustomMacros(false);
                  }}
                  className={cn("chip", goal === g && !customMacros && "chip-on")}
                >
                  {l}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([
                ["calories", "Calories"],
                ["proteinG", "Protein g"],
                ["carbsG", "Carbs g"],
                ["fatG", "Fat g"],
              ] as const).map(([k, l]) => (
                <div key={k} className="rounded-xl border border-line bg-surface-2 p-3">
                  <label className="label">{l}</label>
                  <input
                    type="number"
                    className="input font-mono text-base font-bold tabular-nums"
                    value={macros[k]}
                    onChange={(e) => {
                      setMacros({ ...macros, [k]: Number(e.target.value) });
                      setCustomMacros(true);
                    }}
                  />
                </div>
              ))}
            </div>
            <p className="text-xs text-ink-soft">
              Plans are scored against these; the week&apos;s average lands within ±10% calories and at or above your protein target whenever the deals allow.
            </p>
          </section>
        )}

        {step === 6 && (
          <section className="fade-up space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl font-bold">What&apos;s already in your pantry?</h2>
                <p className="mt-1.5 text-sm text-ink-soft">We won&apos;t put these on your list. You can edit the pantry any time.</p>
              </div>
              {pantry.length > 0 && <span className="badge-green">{pantry.length} stocked</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              {quickPicks.map((p) => (
                <button key={p.id} type="button" onClick={() => toggle(pantry, setPantry, p.id)} className={cn("chip", pantry.includes(p.id) && "chip-on")}>
                  {pantry.includes(p.id) && <Check className="mr-1 h-3.5 w-3.5 text-leaf-600" />}
                  {p.name}
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="mt-8 flex items-center justify-between border-t border-dashed border-line pt-5">
          <button type="button" className="btn-ghost" disabled={step === 0 || busy} onClick={() => setStep(step - 1)}>
            <ArrowLeft className="h-4 w-4" />Back
          </button>
          <button
            type="button"
            className={step === STEPS.length - 1 ? "btn-accent" : "btn-primary"}
            disabled={busy}
            onClick={() => saveStep(step + 1)}
          >
            {busy && <Spinner />}
            {step === STEPS.length - 1 ? "Show me this week's deals" : "Continue"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99 }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <div className="inline-flex items-center overflow-hidden rounded-xl border border-line-strong/80 bg-surface shadow-[var(--shadow-tactile-sm)]">
      <button
        type="button"
        className="grid h-11 w-11 cursor-pointer place-items-center text-lg font-bold text-ink transition hover:bg-paper-2 active:bg-paper-2"
        onClick={() => onChange(Math.max(min, value - 1))}
        aria-label="Decrease"
      >
        −
      </button>
      <span className="min-w-[3rem] border-x border-line px-2 text-center font-mono text-lg font-bold tabular-nums">{value}</span>
      <button
        type="button"
        className="grid h-11 w-11 cursor-pointer place-items-center text-lg font-bold text-ink transition hover:bg-paper-2 active:bg-paper-2"
        onClick={() => onChange(Math.min(max, value + 1))}
        aria-label="Increase"
      >
        +
      </button>
    </div>
  );
}