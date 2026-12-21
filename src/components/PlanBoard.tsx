"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, Shuffle, Pin, PinOff, Sparkles, ListChecks, Store, Car, Info, Refrigerator, ChefHat } from "lucide-react";
import type { PlanView } from "@/lib/services/plan";
import type { MacroTargets } from "@/db/schema";
import { api, ApiError, fmtMoney, fmtPercent, fmtPortion, fmtServings } from "@/lib/client";
import { skillLabel, styleLabel, adventurousnessLabel, type Adventurousness, type CookingSkill } from "@/lib/planner/cooking-prefs";
import { Alert, Modal, Progress, Spinner, Stat, Toggle, cn } from "./ui";
import { RecipeDetail } from "./RecipeDetail";

type Props = {
  initial: PlanView | null;
  profile: {
    budgetCents: number;
    householdSize: number;
    mealsPerDay: number;
    maxStores: number;
    macroTargets: MacroTargets | null;
    leftoverNight: boolean;
    cuisinePrefs?: string[];
    cookingSkill?: CookingSkill;
    adventurousness?: Adventurousness;
  };
  aiAvailable: boolean;
};
const MEAL_LABEL: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" };

function sameStringSet(a?: readonly string[], b?: readonly string[]) {
  const sa = [...(a ?? [])].sort();
  const sb = [...(b ?? [])].sort();
  return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
}

export function PlanBoard({ initial, profile, aiAvailable }: Props) {
  const router = useRouter();
  const [plan, setPlan] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [openRecipe, setOpenRecipe] = useState<string | null>(null);
  const [useAi, setUseAi] = useState(aiAvailable);
  const [showWhy, setShowWhy] = useState(false);
  const [leftoverNight, setLeftoverNight] = useState(profile.leftoverNight);

  // The choice is saved to the profile so it sticks, and applies the next time a plan is built.
  async function changeLeftoverNight(v: boolean) {
    setLeftoverNight(v); setError(null);
    try { await api("/api/profile", { method: "PUT", json: { leftoverNight: v } }); } catch (e) { setLeftoverNight(!v); setError(e instanceof ApiError ? e.message : "Could not save that setting"); }
  }
  const leftoverToggle = (
    <label className="inline-flex items-center gap-2 text-sm" title="Skip one dinner a week. Nothing is planned or bought for it; eat up what's in the fridge.">
      <Toggle checked={leftoverNight} onChange={changeLeftoverNight} label="Leftovers night" />
      <span>Leftovers night <span className="text-ink-soft">(skip one dinner)</span></span>
    </label>
  );

  async function generate() {
    setBusy("plan"); setError(null);
    try {
      await api("/api/plan", { method: "POST", json: { useAi, keepRecipeIds: [...pinned], overrides: { leftoverNight } } });
      const r = await api<{ plan: PlanView | null }>("/api/plan");
      setPlan(r.plan); router.refresh();
    } catch (e) { setError(e instanceof ApiError ? e.message : "Could not build a plan"); } finally { setBusy(null); }
  }
  async function swap(slotId: string) {
    setBusy(slotId); setError(null);
    try { const r = await api<{ plan: PlanView }>(`/api/plan/slots/${slotId}`, { method: "POST", json: {} }); setPlan(r.plan); router.refresh(); } catch (e) { setError(e instanceof ApiError ? e.message : "Swap failed"); } finally { setBusy(null); }
  }
  const togglePin = (id: string) => setPinned((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const profStyles = profile.cuisinePrefs ?? [];
  const profSkill = profile.cookingSkill ?? "everyday";
  const profAdv = profile.adventurousness ?? "mix";
  const hasCustomPrefs = profStyles.length > 0 || profSkill !== "everyday" || profAdv !== "mix";

  if (!plan) {
    return (
      <div className="mx-auto max-w-xl space-y-5 py-10 text-center">
        <div className="text-5xl">🥦</div>
        <h1 className="text-2xl font-bold">Build this week&apos;s plan</h1>
        <p className="text-sm text-ink-soft">{profile.mealsPerDay} meals a day × 7 days for {profile.householdSize} {profile.householdSize === 1 ? "person" : "people"} on {fmtMoney(profile.budgetCents)}, using only items that are 20%+ below their normal price at up to {profile.maxStores} {profile.maxStores === 1 ? "store" : "stores"} near you.</p>
        <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs">
          {profStyles.slice(0, 3).map((id) => <span key={id} className="chip chip-on">{styleLabel(id)}</span>)}
          {profSkill !== "everyday" && <span className="chip">{skillLabel(profSkill)}</span>}
          {profAdv !== "mix" && <span className="chip">{adventurousnessLabel(profAdv)}</span>}
          <Link href="/app/settings#cooking-preferences" className="inline-flex items-center gap-1 font-semibold text-leaf-700 hover:underline">
            <ChefHat className="h-3.5 w-3.5" />{hasCustomPrefs ? "Edit cooking preferences" : "Set cooking preferences"}
          </Link>
        </div>
        {aiAvailable && <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" className="accent-leaf-600" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} />Let the AI chef refine swaps and write the plan notes</label>}
        <div>{leftoverToggle}</div>
        {error && <Alert tone="error">{error}</Alert>}
        <button className="btn-primary btn-lg" disabled={busy === "plan"} onClick={generate}>{busy === "plan" ? <Spinner /> : <Sparkles className="h-4 w-4" />}{busy === "plan" ? "Pricing recipes against the ads…" : "Generate my plan"}</button>
      </div>
    );
  }

  const s = plan.plan.summary;
  const c = plan.plan.constraints;
  const macros = s.macrosPerPersonPerDay;
  const tgt = c.macroTargets ?? profile.macroTargets;
  const over = s.weeklyCents > c.budgetCents;
  // What you hand over at the register, measured against the cap you set. Staples bought in full count in full here.
  const cashOver = s.totalCents - c.budgetCents;
  const leftoverDay = c.leftoverNight && c.days >= 2 ? c.days - 1 : -1;
  const leftoverPending = leftoverNight !== Boolean(c.leftoverNight);
  const planStyles = c.cuisinePrefs ?? [];
  const planSkill = c.cookingSkill ?? "everyday";
  const planAdv = c.adventurousness ?? "mix";
  const prefsPending = !sameStringSet(profStyles, planStyles) || profSkill !== planSkill || profAdv !== planAdv;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Week of {new Date(plan.plan.weekStart).toLocaleDateString("en-US", { month: "long", day: "numeric" })}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft"><span className="inline-flex items-center gap-1"><Store className="h-3.5 w-3.5" />{s.storeNames.join(" + ") || "Any store"}</span><span className="inline-flex items-center gap-1"><Car className="h-3.5 w-3.5" />{s.travelMiles.toFixed(1)} mi round trip{s.unlocatedStoreNames?.length ? <span className="text-ink-soft"> + {s.unlocatedStoreNames.join(", ")} (street location not confirmed, so its miles are not counted)</span> : null}</span>{s.aiModel && <span className="inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5 text-citrus-600" />AI-refined</span>}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            {planStyles.slice(0, 3).map((id) => <span key={id} className="badge-green">{styleLabel(id)}</span>)}
            {planStyles.length > 3 && <span className="badge-gray">+{planStyles.length - 3} more</span>}
            {planSkill !== "everyday" && <span className="badge-gray">{skillLabel(planSkill)}</span>}
            {planAdv !== "mix" && <span className="badge-gray">{adventurousnessLabel(planAdv)}</span>}
            <Link href="/app/settings#cooking-preferences" className="inline-flex items-center gap-1 font-semibold text-leaf-700 hover:underline">
              <ChefHat className="h-3.5 w-3.5" />{planStyles.length || planSkill !== "everyday" || planAdv !== "mix" ? "Edit cooking prefs" : "Add cooking prefs"}
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {leftoverToggle}
          <Link href="/app/list" className="btn-secondary"><ListChecks className="h-4 w-4" />Shopping list</Link>
          <button className="btn-primary" disabled={busy === "plan"} onClick={generate} title={pinned.size ? `Keeps ${pinned.size} pinned meals` : "Build a fresh plan"}>{busy === "plan" ? <Spinner /> : <RefreshCw className="h-4 w-4" />}Regenerate{pinned.size ? ` (keep ${pinned.size})` : ""}</button>
        </div>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {leftoverPending && <Alert tone="info">{leftoverNight ? "Leftovers night is on." : "Leftovers night is off."} Regenerate to apply it to this week&apos;s plan.</Alert>}
      {prefsPending && <Alert tone="info">Your cooking preferences changed since this plan was built. Regenerate to apply them to this week&apos;s menu.</Alert>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Amount due at checkout" value={fmtMoney(s.totalCents)} hint={cashOver > 0 ? <span className="text-tomato-600">{c.hardCap ? "Hard cap not met: " : ""}{fmtMoney(cashOver)} over your {fmtMoney(c.budgetCents)} cap{s.staplesCents ? ` (${fmtMoney(s.staplesCents)} is staples that last weeks)` : ""}</span> : `${c.hardCap ? "Hard cap met: " : ""}${fmtMoney(-cashOver)} left under your ${fmtMoney(c.budgetCents)} cap · estimate until you check prices in store`} tone={cashOver > 0 ? "red" : "green"} />
        <Stat label="Saved vs regular price" value={fmtMoney(s.savingsCents)} hint={`${fmtPercent(s.savingsPct)} off · ${fmtPercent(s.dealCoveragePct)} of the basket is on sale`} tone="green" />
        <Stat label="Food used this week" value={fmtMoney(s.weeklyCents)} hint={over ? <span className="text-tomato-600">{fmtMoney(s.weeklyCents - c.budgetCents)} over your {fmtMoney(c.budgetCents)} budget</span> : s.staplesCents ? `staples are counted only for the share this week uses` : "everything is used this week"} tone={over ? "red" : undefined} />
        <Stat label="Per plate" value={fmtMoney(Math.round(s.weeklyCents / Math.max(1, plan.slots.reduce((a, x) => a + x.servings, 0))))} hint={`${plan.slots.length} meals · ${fmtServings(plan.slots.reduce((a, x) => a + x.servings, 0))} servings`} />
      </div>
      {tgt && (
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between text-sm font-semibold"><span>Daily macros per person vs target</span><span className="text-xs font-normal text-ink-soft">averaged across the week</span></div>
          <div className="grid gap-3 sm:grid-cols-4">
            {([["calories", "Calories", ""], ["proteinG", "Protein", "g"], ["carbsG", "Carbs", "g"], ["fatG", "Fat", "g"]] as const).map(([k, l, u]) => { const v = macros[k]; const t = tgt[k]; const ratio = t ? v / t : 1; const tone = k === "proteinG" ? (ratio >= 0.9 ? "green" : ratio >= 0.75 ? "amber" : "red") : Math.abs(ratio - 1) <= 0.1 ? "green" : Math.abs(ratio - 1) <= 0.2 ? "amber" : "red"; return (
              <div key={k}><div className="flex justify-between text-xs"><span>{l}</span><span className="tabular-nums"><b>{v}{u}</b> / {t}{u}</span></div><Progress value={v} max={t} tone={tone} /></div>); })}
          </div>
        </div>
      )}
      <div className="card p-4 text-sm">
        <button className="flex w-full items-center justify-between font-semibold" onClick={() => setShowWhy(!showWhy)}><span className="inline-flex items-center gap-2"><Info className="h-4 w-4 text-leaf-700" />Why this plan</span><span className="text-xs text-ink-soft">{showWhy ? "hide" : "show"}</span></button>
        {showWhy && <div className="mt-3 space-y-3"><p className="text-ink-soft">{s.explanation}</p>{s.tips.length > 0 && <ul className="list-disc space-y-1 pl-5 text-ink-soft">{s.tips.map((t) => <li key={t}>{t}</li>)}</ul>}</div>}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
        {plan.days.map((day) => (
          <div key={day.dayIndex} className="space-y-2">
            <div className="px-1 text-xs font-bold uppercase tracking-wide text-ink-soft">{day.label}</div>
            {day.slots.map((slot) => { const isPinned = pinned.has(slot.recipeId); return (
              <div key={slot.id} className={cn("card group relative p-3 transition", busy === slot.id && "opacity-50", isPinned && "border-leaf-500")}>
                <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-ink-soft">
                  <span>{MEAL_LABEL[slot.mealType] ?? slot.mealType}</span>
                  {slot.mealType === "dinner" && slot.recipe.dietTags.includes("special") && <span data-testid="weekend-special" className="whitespace-nowrap rounded bg-amber-100 px-1 text-amber-800 normal-case tracking-normal" title={`${slot.recipe.prepMinutes + slot.recipe.cookMinutes} minutes start to finish`}>⭐ {day.dayIndex === 0 || day.dayIndex === 6 ? "Weekend special" : "Special"}</span>}
                </div>
                <button className="mt-0.5 text-left" onClick={() => setOpenRecipe(slot.recipeId)}><span className="mr-1">{slot.recipe.emoji}</span><span className="text-sm font-semibold leading-snug hover:underline">{slot.recipe.name}</span></button>
                <div className="mt-1 flex items-center justify-between text-xs text-ink-soft"><span>{fmtMoney(slot.costCents)} · {fmtServings(slot.servings)} srv</span>{slot.dealCoveragePct >= 0.5 && <span className="badge-green">{fmtPercent(slot.dealCoveragePct)} on sale</span>}</div>
                {slot.macros && (() => {
                  const portion = Math.max(1, slot.servings / Math.max(1, c.householdSize));
                  return (
                    <div className="mt-1 flex flex-wrap items-center gap-x-1 text-[11px] text-ink-soft">
                      <span>{Math.round(slot.macros.calories * portion)} kcal · {Math.round(slot.macros.proteinG * portion)}g protein per plate</span>
                      {portion > 1.01 && <span className="whitespace-nowrap rounded bg-leaf-50 px-1 font-semibold text-leaf-700" title="Bigger plates to reach your calorie goal">{`${fmtPortion(portion)} plate`}</span>}
                    </div>
                  );
                })()}
                {slot.why && <div className="mt-1 line-clamp-2 text-[11px] text-ink-soft" title={slot.why}>{slot.why}</div>}
                <div className="mt-2 flex gap-1">
                  <button className="btn-ghost btn-sm flex-1" disabled={Boolean(busy)} onClick={() => swap(slot.id)} title="Swap for the next-best deal meal"><Shuffle className="h-3.5 w-3.5" />Swap</button>
                  <button className={cn("btn-ghost btn-sm", isPinned && "text-leaf-700")} onClick={() => togglePin(slot.recipeId)} title={isPinned ? "Unpin" : "Keep this meal when regenerating"}>{isPinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}</button>
                </div>
              </div>); })}
            {day.dayIndex === leftoverDay && (
              <div className="card border-dashed bg-leaf-50/40 p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-ink-soft">Dinner</div>
                <div className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold"><Refrigerator className="h-4 w-4 text-leaf-700" />Leftovers night</div>
                <div className="mt-1 text-[11px] text-ink-soft">Nothing planned or bought. Eat up what&apos;s in the fridge.</div>
              </div>
            )}
          </div>
        ))}
      </div>
      <Modal open={Boolean(openRecipe)} onClose={() => setOpenRecipe(null)} title="Recipe" wide>{openRecipe && <RecipeDetail id={openRecipe} servings={plan.slots.find((x) => x.recipeId === openRecipe)?.servings} />}</Modal>
    </div>
  );
}