"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, MapPin, Users, Wallet, Salad, Dumbbell, Store } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { Alert, Spinner, cn } from "./ui";
import { DIET_OPTIONS, ALLERGEN_OPTIONS } from "@/data/recipes";
import { suggestMacros } from "@/lib/nutrition";
import type { Profile } from "@/db/schema";

const STEPS = ["Location", "Household", "Budget", "Diet", "Macros", "Pantry"] as const;

export function OnboardingWizard({ profile, quickPicks }: { profile: Profile; quickPicks: { id: string; name: string }[] }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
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
  const [goal, setGoal] = useState<"maintain" | "lose" | "gain" | "high_protein">("maintain");
  const [macros, setMacros] = useState(profile.macroTargets ?? suggestMacros({ goal: "maintain" }));
  const [customMacros, setCustomMacros] = useState(Boolean(profile.macroTargets));
  const [pantry, setPantry] = useState<string[]>([]);
  const [scanning, setScanning] = useState<string | null>(null);

  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  async function saveStep(next: number) {
    setError(null);
    if (step === 0 && !/^\d{5}$/.test(zip)) { setError("Enter a 5-digit US ZIP code."); return; }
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
      if (step === 4) await api("/api/profile", { method: "PUT", json: { macroTargets: macros } });
      if (step === 5) {
        for (const id of pantry) { const q = quickPicks.find((p) => p.id === id)!; await api("/api/pantry", { method: "POST", json: { label: q.name, canonicalId: id } }); }
        await api("/api/profile", { method: "PUT", json: { onboarded: true } });
        router.push("/app?welcome=1");
        router.refresh();
        return;
      }
      setStep(next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save. Try again.");
      setScanning(null);
    } finally { setBusy(false); }
  }

  const icons = [MapPin, Users, Wallet, Salad, Dumbbell, Store];
  return (
    <div className="card overflow-hidden">
      <ol className="flex border-b border-line bg-paper-2/60 text-xs">
        {STEPS.map((s, i) => { const Icon = icons[i]; return (
          <li key={s} className={cn("flex flex-1 items-center justify-center gap-1.5 px-2 py-3 font-semibold", i === step ? "bg-surface text-leaf-700" : i < step ? "text-leaf-700/70" : "text-ink-soft/60")}>
            {i < step ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}<span className="hidden sm:inline">{s}</span>
          </li>); })}
      </ol>
      <div className="p-6 sm:p-8">
        {error && <Alert tone="error" className="mb-4">{error}</Alert>}
        {step === 0 && (
          <section className="fade-up space-y-5">
            <h2 className="text-xl font-bold">Where do you shop?</h2>
            <p className="text-sm text-ink-soft">We pull the weekly ads of every grocery store within your radius and compare unit prices across all of them.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label className="label">ZIP code</label><input className="input text-lg tracking-widest" inputMode="numeric" value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))} placeholder="60614" autoFocus /></div>
              <div><label className="label">Radius: {radius} miles</label><input type="range" min={1} max={15} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="mt-3 w-full accent-leaf-600" /></div>
            </div>
            {scanning && <Alert tone="info"><span className="inline-flex items-center gap-2"><Spinner />{scanning} (first time for a ZIP takes ~10–20 s)</span></Alert>}
          </section>
        )}
        {step === 1 && (
          <section className="fade-up space-y-5">
            <h2 className="text-xl font-bold">Who are we feeding?</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <div><label className="label">People in the household</label><Stepper value={people} min={1} max={12} onChange={setPeople} /></div>
              <div><label className="label">Meals per day to plan</label>
                <div className="flex gap-2">{[1, 2, 3, 4].map((m) => <button key={m} type="button" onClick={() => setMeals(m)} className={cn("chip", meals === m && "chip-on")}>{m === 1 ? "Dinner" : m === 2 ? "Lunch + dinner" : m === 3 ? "3 meals" : "3 + snack"}</button>)}</div>
              </div>
            </div>
          </section>
        )}
        {step === 2 && (
          <section className="fade-up space-y-5">
            <h2 className="text-xl font-bold">Weekly grocery budget</h2>
            <div className="flex items-end gap-2"><span className="text-3xl font-bold">$</span><input type="number" min={10} max={2000} value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="input max-w-[10rem] text-3xl font-bold" /><span className="pb-2 text-sm text-ink-soft">per week for {people} {people === 1 ? "person" : "people"} · ${(budget / Math.max(1, people * 7 * meals)).toFixed(2)} per plate</span></div>
            <input type="range" min={20} max={400} step={5} value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="w-full accent-leaf-600" />
            <div className="grid gap-5 sm:grid-cols-2">
              <div><label className="label">Max stores per trip</label><div className="flex gap-2">{[1, 2, 3].map((n) => <button key={n} type="button" onClick={() => setStores(n)} className={cn("chip", stores === n && "chip-on")}>{n}</button>)}</div><p className="mt-2 text-xs text-ink-soft">We only add a second store when it saves more than the drive costs.</p></div>
              <div><label className="label">Max cook time per meal: {prep} min</label><input type="range" min={10} max={120} step={5} value={prep} onChange={(e) => setPrep(Number(e.target.value))} className="mt-3 w-full accent-leaf-600" /></div>
            </div>
          </section>
        )}
        {step === 3 && (
          <section className="fade-up space-y-5">
            <h2 className="text-xl font-bold">Diet and allergies</h2>
            <div><label className="label">Eating style</label><div className="flex flex-wrap gap-2">{DIET_OPTIONS.map((d) => <button key={d.id} type="button" onClick={() => toggle(diet, setDiet, d.id)} className={cn("chip", diet.includes(d.id) && "chip-on")}>{d.label}</button>)}</div></div>
            <div><label className="label">Allergens to avoid</label><div className="flex flex-wrap gap-2">{ALLERGEN_OPTIONS.map((d) => <button key={d.id} type="button" onClick={() => toggle(allergens, setAllergens, d.id)} className={cn("chip", allergens.includes(d.id) && "chip-on")}>{d.label}</button>)}</div></div>
            <div><label className="label">Foods you won&apos;t eat (comma separated)</label><input className="input" value={dislikes} onChange={(e) => setDislikes(e.target.value)} placeholder="mushrooms, tofu, cilantro" /></div>
          </section>
        )}
        {step === 4 && (
          <section className="fade-up space-y-5">
            <h2 className="text-xl font-bold">Macro targets (per person, per day)</h2>
            <div className="flex flex-wrap gap-2">{([["maintain", "Maintain"], ["lose", "Lose fat"], ["gain", "Build muscle"], ["high_protein", "High protein"]] as const).map(([g, l]) => <button key={g} type="button" onClick={() => { setGoal(g); setMacros(suggestMacros({ goal: g })); setCustomMacros(false); }} className={cn("chip", goal === g && !customMacros && "chip-on")}>{l}</button>)}</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([["calories", "Calories"], ["proteinG", "Protein g"], ["carbsG", "Carbs g"], ["fatG", "Fat g"]] as const).map(([k, l]) => (
                <div key={k}><label className="label">{l}</label><input type="number" className="input" value={macros[k]} onChange={(e) => { setMacros({ ...macros, [k]: Number(e.target.value) }); setCustomMacros(true); }} /></div>
              ))}
            </div>
            <p className="text-xs text-ink-soft">Plans are scored against these; the week&apos;s average lands within ±10% calories and at or above your protein target whenever the deals allow.</p>
          </section>
        )}
        {step === 5 && (
          <section className="fade-up space-y-5">
            <h2 className="text-xl font-bold">What&apos;s already in your pantry?</h2>
            <p className="text-sm text-ink-soft">We won&apos;t put these on your list. You can edit the pantry any time.</p>
            <div className="flex flex-wrap gap-2">{quickPicks.map((p) => <button key={p.id} type="button" onClick={() => toggle(pantry, setPantry, p.id)} className={cn("chip", pantry.includes(p.id) && "chip-on")}>{p.name}</button>)}</div>
          </section>
        )}
        <div className="mt-8 flex items-center justify-between">
          <button type="button" className="btn-ghost" disabled={step === 0 || busy} onClick={() => setStep(step - 1)}>Back</button>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => saveStep(step + 1)}>{busy && <Spinner />}{step === STEPS.length - 1 ? "Show me this week's deals" : "Continue"}<ArrowRight className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99 }: { value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <div className="inline-flex items-center rounded-xl border border-line bg-surface">
      <button type="button" className="px-3 py-2 text-lg" onClick={() => onChange(Math.max(min, value - 1))} aria-label="Decrease">−</button>
      <span className="min-w-[2.5rem] text-center text-lg font-bold tabular-nums">{value}</span>
      <button type="button" className="px-3 py-2 text-lg" onClick={() => onChange(Math.min(max, value + 1))} aria-label="Increase">+</button>
    </div>
  );
}
