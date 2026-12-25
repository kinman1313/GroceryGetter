"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, Shuffle, Pin, PinOff, Sparkles, ListChecks, Store, Car, Info, Refrigerator, ChevronDown, ChevronUp, ChefHat } from "lucide-react";
import type { PlanView } from "@/lib/services/plan";
import type { MacroTargets } from "@/db/schema";
import { api, ApiError, fmtMoney, fmtPercent, fmtPortion, fmtServings } from "@/lib/client";
import { hapticTick } from "@/lib/haptics";
import { skillLabel, styleLabel, adventurousnessLabel, type Adventurousness, type CookingSkill } from "@/lib/planner/cooking-prefs";
import { Alert, Modal, Progress, Spinner, Stamp, Stat, Toggle, cn } from "./ui";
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

type SwapDelta = {
  slotId: string;
  costDeltaCents: number;
  proteinDeltaG: number | null;
  key: number;
};

const MEAL_LABEL: Record<string, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" };

function sameStringSet(a?: readonly string[], b?: readonly string[]) {
  const sa = [...(a ?? [])].sort();
  const sb = [...(b ?? [])].sort();
  return sa.length === sb.length && sa.every((v, i) => v === sb[i]);
}

function fmtSignedMoney(cents: number) {
  if (cents === 0) return "$0.00";
  return `${cents > 0 ? "+" : "−"}${fmtMoney(Math.abs(cents))}`;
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
  const [swapDelta, setSwapDelta] = useState<SwapDelta | null>(null);

  useEffect(() => {
    if (!swapDelta) return;
    const t = setTimeout(() => setSwapDelta(null), 5000);
    return () => clearTimeout(t);
  }, [swapDelta]);

  // The choice is saved to the profile so it sticks, and applies the next time a plan is built.
  async function changeLeftoverNight(v: boolean) {
    setLeftoverNight(v);
    setError(null);
    try {
      await api("/api/profile", { method: "PUT", json: { leftoverNight: v } });
    } catch (e) {
      setLeftoverNight(!v);
      setError(e instanceof ApiError ? e.message : "Could not save that setting");
    }
  }

  const leftoverToggle = (
    <label
      className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs font-semibold"
      title="Skip one dinner a week. Nothing is planned or bought for it; eat up what's in the fridge."
    >
      <Toggle checked={leftoverNight} onChange={changeLeftoverNight} label="Leftovers night" />
      <span>
        Leftovers night <span className="font-normal text-ink-soft">(skip one dinner)</span>
      </span>
    </label>
  );

  async function generate() {
    setBusy("plan");
    setError(null);
    setSwapDelta(null);
    try {
      await api("/api/plan", { method: "POST", json: { useAi, keepRecipeIds: [...pinned], overrides: { leftoverNight } } });
      const r = await api<{ plan: PlanView | null }>("/api/plan");
      setPlan(r.plan);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not build a plan");
    } finally {
      setBusy(null);
    }
  }

  async function swap(slotId: string) {
    const prevSlot = plan?.slots.find((x) => x.id === slotId);
    const prevHousehold = Math.max(1, plan?.plan.constraints.householdSize ?? profile.householdSize);
    setBusy(slotId);
    setError(null);
    try {
      const r = await api<{ plan: PlanView }>(`/api/plan/slots/${slotId}`, { method: "POST", json: {} });
      setPlan(r.plan);
      const nextSlot = r.plan.slots.find((x) => x.id === slotId);
      if (prevSlot && nextSlot) {
        hapticTick(10);
        const prevPortion = Math.max(1, prevSlot.servings / prevHousehold);
        const nextPortion = Math.max(1, nextSlot.servings / Math.max(1, r.plan.plan.constraints.householdSize));
        const proteinDeltaG =
          prevSlot.macros && nextSlot.macros
            ? Math.round(nextSlot.macros.proteinG * nextPortion) - Math.round(prevSlot.macros.proteinG * prevPortion)
            : null;
        setSwapDelta((cur) => ({
          slotId,
          costDeltaCents: nextSlot.costCents - prevSlot.costCents,
          proteinDeltaG,
          key: (cur?.key ?? 0) + 1,
        }));
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Swap failed");
    } finally {
      setBusy(null);
    }
  }

  const togglePin = (id: string) =>
    setPinned((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const profStyles = profile.cuisinePrefs ?? [];
  const profSkill = profile.cookingSkill ?? "everyday";
  const profAdv = profile.adventurousness ?? "mix";
  const hasCustomPrefs = profStyles.length > 0 || profSkill !== "everyday" || profAdv !== "mix";

  if (!plan) {
    return (
      <div className="card mx-auto max-w-xl overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="ledger-grid space-y-5 p-8 text-center">
          <div className="text-5xl">🥦</div>
          <div>
            <span className="badge-green">7-Day Circular Solver</span>
            <h1 className="mt-2 font-display text-3xl font-extrabold">Build this week&apos;s plan</h1>
          </div>
          <p className="text-sm leading-relaxed text-ink-soft">
            {profile.mealsPerDay} meals a day × 7 days for {profile.householdSize} {profile.householdSize === 1 ? "person" : "people"} on{" "}
            <b className="font-mono text-ink tabular-nums">{fmtMoney(profile.budgetCents)}</b>, using only items that are 20%+ below their normal price at up to {profile.maxStores} {profile.maxStores === 1 ? "store" : "stores"} near you.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs">
            {profStyles.slice(0, 3).map((id) => (
              <span key={id} className="chip chip-on">{styleLabel(id)}</span>
            ))}
            {profSkill !== "everyday" && <span className="chip">{skillLabel(profSkill)}</span>}
            {profAdv !== "mix" && <span className="chip">{adventurousnessLabel(profAdv)}</span>}
            <Link href="/app/settings#cooking-preferences" className="inline-flex items-center gap-1 font-semibold text-leaf-700 hover:underline">
              <ChefHat className="h-3.5 w-3.5" />
              {hasCustomPrefs ? "Edit cooking preferences" : "Set cooking preferences"}
            </Link>
          </div>
          <div className="flex flex-col items-center gap-3">
            {aiAvailable && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="accent-leaf-600" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} />
                Let the AI chef refine swaps and write the plan notes
              </label>
            )}
            {leftoverToggle}
          </div>
          {error && <Alert tone="error">{error}</Alert>}
          <button type="button" className="btn-accent btn-lg" disabled={busy === "plan"} onClick={generate}>
            {busy === "plan" ? <Spinner /> : <Sparkles className="h-4 w-4" />}
            {busy === "plan" ? "Pricing recipes against the ads…" : "Generate my plan"}
          </button>
        </div>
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
      {/* Weekly Plan Ledger Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-dashed border-line pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-citrus-600">
              7-Day Menu Ledger
            </span>
            {c.hardCap && (
              <Stamp tone={cashOver > 0 ? "red" : "green"} className="py-0.5 text-[10px]">
                {cashOver > 0 ? "Over Hard Cap" : "Hard Cap Met"}
              </Stamp>
            )}
            {s.aiModel && (
              <span className="badge-amber">
                <Sparkles className="h-3 w-3" />AI-refined
              </span>
            )}
          </div>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight">
            Week of {new Date(plan.plan.weekStart).toLocaleDateString("en-US", { month: "long", day: "numeric" })}
          </h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-ink-soft">
            <span className="inline-flex items-center gap-1">
              <Store className="h-3.5 w-3.5 text-leaf-700" />
              {s.storeNames.join(" + ") || "Any store"}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Car className="h-3.5 w-3.5 text-leaf-700" />
              {s.travelMiles.toFixed(1)} mi round trip
              {s.unlocatedStoreNames?.length ? (
                <span className="text-ink-soft">
                  {" "}+ {s.unlocatedStoreNames.join(", ")} (street location not confirmed, so its miles are not counted)
                </span>
              ) : null}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            {planStyles.slice(0, 3).map((id) => (
              <span key={id} className="badge-green">{styleLabel(id)}</span>
            ))}
            {planStyles.length > 3 && <span className="badge-gray">+{planStyles.length - 3} more</span>}
            {planSkill !== "everyday" && <span className="badge-gray">{skillLabel(planSkill)}</span>}
            {planAdv !== "mix" && <span className="badge-gray">{adventurousnessLabel(planAdv)}</span>}
            <Link href="/app/settings#cooking-preferences" className="inline-flex items-center gap-1 font-semibold text-leaf-700 hover:underline">
              <ChefHat className="h-3.5 w-3.5" />
              {planStyles.length || planSkill !== "everyday" || planAdv !== "mix" ? "Edit cooking prefs" : "Add cooking prefs"}
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {leftoverToggle}
          <Link href="/app/list" className="btn-secondary">
            <ListChecks className="h-4 w-4" />Shopping list
          </Link>
          <button
            type="button"
            className="btn-primary"
            disabled={busy === "plan"}
            onClick={generate}
            title={pinned.size ? `Keeps ${pinned.size} pinned meals` : "Build a fresh plan"}
          >
            {busy === "plan" ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
            Regenerate{pinned.size ? ` (keep ${pinned.size})` : ""}
          </button>
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {leftoverPending && (
        <Alert tone="info">
          {leftoverNight ? "Leftovers night is on." : "Leftovers night is off."} Regenerate to apply it to this week&apos;s plan.
        </Alert>
      )}
      {prefsPending && (
        <Alert tone="info">
          Your cooking preferences changed since this plan was built. Regenerate to apply them to this week&apos;s menu.
        </Alert>
      )}

      {/* Checkout & Savings Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label="Amount due at checkout"
          value={fmtMoney(s.totalCents)}
          hint={
            cashOver > 0 ? (
              <span className="text-tomato-600">
                {c.hardCap ? "Hard cap not met: " : ""}
                {fmtMoney(cashOver)} over your {fmtMoney(c.budgetCents)} cap
                {s.staplesCents ? ` (${fmtMoney(s.staplesCents)} is staples that last weeks)` : ""}
              </span>
            ) : (
              `${c.hardCap ? "Hard cap met: " : ""}${fmtMoney(-cashOver)} left under your ${fmtMoney(c.budgetCents)} cap · estimate until you check prices in store`
            )
          }
          tone={cashOver > 0 ? "red" : "green"}
        />
        <Stat
          label="Saved vs regular price"
          value={fmtMoney(s.savingsCents)}
          hint={`${fmtPercent(s.savingsPct)} off · ${fmtPercent(s.dealCoveragePct)} of the basket is on sale`}
          tone="green"
        />
        <Stat
          label="Food used this week"
          value={fmtMoney(s.weeklyCents)}
          hint={
            over ? (
              <span className="text-tomato-600">{fmtMoney(s.weeklyCents - c.budgetCents)} over your {fmtMoney(c.budgetCents)} budget</span>
            ) : s.staplesCents ? (
              "staples are counted only for the share this week uses"
            ) : (
              "everything is used this week"
            )
          }
          tone={over ? "red" : undefined}
        />
        <Stat
          label="Per plate"
          value={fmtMoney(Math.round(s.weeklyCents / Math.max(1, plan.slots.reduce((a, x) => a + x.servings, 0))))}
          hint={`${plan.slots.length} meals · ${fmtServings(plan.slots.reduce((a, x) => a + x.servings, 0))} servings`}
        />
      </div>

      {/* Macro Ledger */}
      {tgt && (
        <div className="card-ledger p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line pb-2.5">
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
              Daily macros per person vs target
            </span>
            <span className="font-mono text-[11px] text-ink-soft">averaged across the week</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            {([
              ["calories", "Calories", ""],
              ["proteinG", "Protein", "g"],
              ["carbsG", "Carbs", "g"],
              ["fatG", "Fat", "g"],
            ] as const).map(([k, l, u]) => {
              const v = macros[k];
              const t = tgt[k];
              const ratio = t ? v / t : 1;
              const tone =
                k === "proteinG"
                  ? ratio >= 0.9
                    ? "green"
                    : ratio >= 0.75
                      ? "amber"
                      : "red"
                  : Math.abs(ratio - 1) <= 0.1
                    ? "green"
                    : Math.abs(ratio - 1) <= 0.2
                      ? "amber"
                      : "red";
              return (
                <div key={k} className="space-y-1.5">
                  <div className="flex justify-between font-mono text-xs">
                    <span className="font-semibold text-ink-soft">{l}</span>
                    <span className="tabular-nums">
                      <b className="text-ink">{v}{u}</b> / {t}{u}
                    </span>
                  </div>
                  <Progress value={v} max={t} tone={tone} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Copilot-in-the-Margins Explanation Note */}
      <div className="ticket-edge p-4 text-sm">
        <button
          type="button"
          className="flex w-full cursor-pointer items-center justify-between font-semibold"
          onClick={() => setShowWhy(!showWhy)}
          aria-expanded={showWhy}
        >
          <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-ink">
            <Info className="h-4 w-4 text-leaf-700" />Why this plan
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-xs text-ink-soft">
            {showWhy ? "hide" : "show"}
            {showWhy ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>
        {showWhy && (
          <div className="mt-3 space-y-3 border-t border-dashed border-line pt-3">
            <p className="leading-relaxed text-ink-soft">{s.explanation}</p>
            {s.tips.length > 0 && (
              <ul className="list-disc space-y-1.5 pl-5 text-ink-soft">
                {s.tips.map((t) => <li key={t}>{t}</li>)}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* 7-Day Grid */}
      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-7">
        {plan.days.map((day) => (
          <div key={day.dayIndex} className="space-y-2.5">
            <div className="rounded-lg border border-line bg-paper-2/90 px-2.5 py-1.5 font-mono text-[11px] font-bold uppercase tracking-widest text-ink">
              {day.label}
            </div>
            {day.slots.map((slot) => {
              const isPinned = pinned.has(slot.recipeId);
              const delta = swapDelta?.slotId === slot.id ? swapDelta : null;
              return (
                <div
                  key={slot.id}
                  className={cn(
                    "card-ledger group relative flex flex-col p-3 transition",
                    busy === slot.id && "opacity-50",
                    isPinned && "border-leaf-600 ring-2 ring-leaf-500/20",
                    delta && "border-citrus-400 ring-2 ring-citrus-400/30",
                  )}
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                    <span>{MEAL_LABEL[slot.mealType] ?? slot.mealType}</span>
                    {slot.mealType === "dinner" && slot.recipe.dietTags.includes("special") && (
                      <span
                        data-testid="weekend-special"
                        className="whitespace-nowrap rounded border border-wood/25 bg-citrus-100 px-1.5 py-0.5 font-mono text-[10px] font-bold normal-case tracking-normal text-citrus-600"
                        title={`${slot.recipe.prepMinutes + slot.recipe.cookMinutes} minutes start to finish`}
                      >
                        ⭐ {day.dayIndex === 0 || day.dayIndex === 6 ? "Weekend special" : "Special"}
                      </span>
                    )}
                  </div>

                  {/* Live Swap Delta Chip */}
                  {delta && (
                    <div
                      key={delta.key}
                      aria-live="polite"
                      className={cn(
                        "stamp-in mt-1.5 inline-flex w-fit items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                        delta.costDeltaCents <= 0
                          ? "border-leaf-500/40 bg-leaf-100 text-leaf-900"
                          : "border-citrus-600/35 bg-citrus-100 text-citrus-600",
                      )}
                    >
                      <span>{fmtSignedMoney(delta.costDeltaCents)}</span>
                      {delta.proteinDeltaG !== null && delta.proteinDeltaG !== 0 && (
                        <span>· {delta.proteinDeltaG > 0 ? `+${delta.proteinDeltaG}` : delta.proteinDeltaG}g P</span>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    className="mt-1 cursor-pointer text-left"
                    onClick={() => setOpenRecipe(slot.recipeId)}
                  >
                    <span className="mr-1">{slot.recipe.emoji}</span>
                    <span className="text-sm font-bold leading-snug hover:text-leaf-700 hover:underline">
                      {slot.recipe.name}
                    </span>
                  </button>

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 font-mono text-[11px] text-ink-soft tabular-nums">
                    <span>{fmtMoney(slot.costCents)} · {fmtServings(slot.servings)} srv</span>
                    {slot.retailCents > slot.costCents && (slot.retailCents - slot.costCents) / slot.retailCents >= 0.05 && (() => {
                      const pct = (slot.retailCents - slot.costCents) / slot.retailCents;
                      return (
                        <span
                          className="badge-green"
                          title={`Est. ${fmtPercent(pct)} below everyday prices (${fmtMoney(slot.retailCents)} → ${fmtMoney(slot.costCents)})`}
                        >
                          {fmtPercent(pct)} below everyday
                        </span>
                      );
                    })()}
                  </div>

                  {slot.macros && (() => {
                    const portion = Math.max(1, slot.servings / Math.max(1, c.householdSize));
                    return (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1 font-mono text-[10px] text-ink-soft tabular-nums">
                        <span>{Math.round(slot.macros.calories * portion)} kcal · {Math.round(slot.macros.proteinG * portion)}g P</span>
                        {portion > 1.01 && (
                          <span
                            className="whitespace-nowrap rounded bg-leaf-50 px-1 font-bold text-leaf-700"
                            title="Bigger plates to reach your calorie goal"
                          >
                            {`${fmtPortion(portion)} plate`}
                          </span>
                        )}
                      </div>
                    );
                  })()}

                  {slot.why && (
                    <div className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-ink-soft" title={slot.why}>
                      {slot.why}
                    </div>
                  )}

                  <div className="mt-2.5 flex gap-1 border-t border-dashed border-line pt-2">
                    <button
                      type="button"
                      className="btn-ghost btn-sm flex-1"
                      disabled={Boolean(busy)}
                      onClick={() => swap(slot.id)}
                      title="Swap for the next-best deal meal"
                    >
                      <Shuffle className="h-3.5 w-3.5" />Swap
                    </button>
                    <button
                      type="button"
                      className={cn("btn-ghost btn-sm px-2", isPinned && "bg-leaf-50 text-leaf-700")}
                      onClick={() => togglePin(slot.recipeId)}
                      title={isPinned ? "Unpin" : "Keep this meal when regenerating"}
                      aria-pressed={isPinned}
                    >
                      {isPinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
            {day.dayIndex === leftoverDay && (
              <div className="ticket-edge bg-leaf-50/45 p-3">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">Dinner</div>
                <div className="mt-1 flex items-center gap-1.5 text-sm font-bold text-leaf-900">
                  <Refrigerator className="h-4 w-4 text-leaf-700" />Leftovers night
                </div>
                <div className="mt-1 text-[11px] leading-snug text-ink-soft">
                  Nothing planned or bought. Eat up what&apos;s in the fridge.
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <Modal open={Boolean(openRecipe)} onClose={() => setOpenRecipe(null)} title="Recipe" wide>
        {openRecipe && <RecipeDetail id={openRecipe} servings={plan.slots.find((x) => x.recipeId === openRecipe)?.servings} />}
      </Modal>
    </div>
  );
}