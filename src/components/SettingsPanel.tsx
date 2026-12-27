"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Save, CreditCard, KeyRound, Trash2, Store, MapPin, Dumbbell, Salad, Palette, ChefHat, ShieldAlert, Wallet, Mail } from "lucide-react";
import type { Profile } from "@/db/schema";
import { api, ApiError, fmtMoney } from "@/lib/client";
import { Alert, Spinner, Toggle, cn } from "./ui";
import { BrandMark } from "./Brand";
import { Stepper } from "./OnboardingWizard";
import { CookingPreferencesFields } from "./CookingPreferencesFields";
import { UpgradeButton } from "./UpgradeButton";
import { PRO_YEARLY_LABEL, PRO_YEARLY_SAVINGS_DOLLARS } from "@/lib/pricing";
import { ProfileCard } from "./ProfileCard";
import { LoyaltyWallet } from "./LoyaltyWallet";
import { ThemePicker } from "./Theme";
import type { LoyaltyCardView } from "@/lib/services/loyalty";
import { DIET_OPTIONS, ALLERGEN_OPTIONS } from "@/data/recipes";
import { suggestMacros } from "@/lib/nutrition";

type StoreRow = {
  id: string;
  chainSlug: string;
  name: string;
  chainName: string;
  distanceMiles: number;
  locationPrecision?: "exact" | "zip_centroid";
  hasCircular: boolean;
  excluded: boolean;
  address: string | null;
};

type Props = {
  profile: Profile;
  user: {
    email: string;
    name: string;
    avatarUrl: string | null;
    plan: string;
    planSource: string;
    isPro: boolean;
    trialDaysLeft: number | null;
    trialEndsLabel: string | null;
  };
  billing: "stripe" | "sandbox" | "off";
  yearly?: boolean;
  cards: LoyaltyCardView[];
  loyaltyChains: { slug: string; name: string; program: string }[];
  kroger: "off" | "available" | "connected";
  guest?: boolean;
};

function SectionHeader({
  index,
  icon: Icon,
  title,
  subtitle,
  badge,
}: {
  index: string;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-dashed border-line pb-4">
      <div>
        <div className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-citrus-600">
          Section {index}
        </div>
        <h2 className="mt-0.5 flex items-center gap-2 font-display text-xl font-bold">
          <Icon className="h-4.5 w-4.5 text-leaf-700" />
          {title}
        </h2>
        {subtitle && <p className="mt-1 text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {badge}
    </div>
  );
}

export function SettingsPanel({ profile, user, billing, yearly = false, cards, loyaltyChains, kroger, guest = false }: Props) {
  const router = useRouter();
  const [p, setP] = useState(profile);
  const [dislikes, setDislikes] = useState(profile.dislikes.join(", "));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);
  const [stores, setStores] = useState<StoreRow[] | null>(null);
  const [pw, setPw] = useState({ current: "", next: "" });

  useEffect(() => {
    api<{ stores: StoreRow[] }>("/api/stores")
      .then((r) => setStores(r.stores))
      .catch(() => setStores([]));
  }, [p.zip, p.radiusMiles]);

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setMsg(null);
    try {
      const t = await fn();
      setMsg({ tone: "success", text: t || "Saved" });
      router.refresh();
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof ApiError ? e.message : "Something went wrong" });
    } finally {
      setBusy(null);
    }
  };

  const save = (key: string, patch: Record<string, unknown>, done?: string) =>
    run(key, async () => {
      const r = await api<{
        profile: Profile;
        ingest: { ran: boolean } | null;
        allergenFix?: { replaced: string[]; removed: string[] } | null;
      }>("/api/profile", { method: "PUT", json: patch });
      // An allergy tap only touches allergies, so unsaved edits elsewhere on the page are kept.
      setP((cur) => (key === "allergens" ? { ...cur, allergens: r.profile.allergens } : key === "digest" ? { ...cur, weeklyDigestOptIn: r.profile.weeklyDigestOptIn } : r.profile));
      const fix = r.allergenFix;
      if (fix) {
        return `Saved. This week's plan was updated for your allergies${fix.replaced.length ? `: replaced ${fix.replaced.join(", ")}` : ""}${fix.removed.length ? `${fix.replaced.length ? ";" : ":"} removed ${fix.removed.join(", ")} (no safe swap was available)` : ""}.`;
      }
      return r.ingest?.ran ? "Saved. Circulars for your new area are being fetched." : done;
    });

  // Allergies are a safety setting, so a tap saves at once instead of waiting for the Save button.
  // The chips stay tappable while a save is in flight: a second tap is never dropped. Taps update a ref at once, and saves run
  // one after another, each sending the newest selection, so the last thing the shopper ticked is always what ends up stored.
  const allergenSel = useRef(profile.allergens);
  const allergenQueue = useRef<Promise<void>>(Promise.resolve());
  const [savingAllergens, setSavingAllergens] = useState(0);
  const toggleAllergen = (id: string) => {
    const cur = allergenSel.current;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    allergenSel.current = next;
    setP((c) => ({ ...c, allergens: next }));
    setSavingAllergens((n) => n + 1);
    allergenQueue.current = allergenQueue.current.then(async () => {
      const sending = allergenSel.current;
      try {
        const r = await api<{ profile: Profile; allergenFix?: { replaced: string[]; removed: string[] } | null }>(
          "/api/profile",
          { method: "PUT", json: { allergens: sending } },
        );
        // Only adopt the server's list if the shopper has not tapped again since this save started.
        if (allergenSel.current === sending) setP((c) => ({ ...c, allergens: r.profile.allergens }));
        const fix = r.allergenFix;
        setMsg({
          tone: "success",
          text: fix
            ? `Saved. This week's plan was updated for your allergies${fix.replaced.length ? `: replaced ${fix.replaced.join(", ")}` : ""}${fix.removed.length ? `${fix.replaced.length ? ";" : ":"} removed ${fix.removed.join(", ")} (no safe swap was available)` : ""}.`
            : "Allergies saved",
        });
        router.refresh();
      } catch (e) {
        setMsg({
          tone: "error",
          text: `${e instanceof ApiError ? e.message : "Something went wrong"} Your allergy selection was not saved; tap again to retry.`,
        });
      } finally {
        setSavingAllergens((n) => n - 1);
      }
    });
  };

  const toggle = (k: "dietTags", id: string) =>
    setP({ ...p, [k]: p[k].includes(id) ? p[k].filter((x) => x !== id) : [...p[k], id] });

  const macros = p.macroTargets ?? suggestMacros({ goal: "maintain" });

  const jumpLinks = [
    { href: "#appearance", label: "Appearance" },
    { href: "#household", label: "Household" },
    { href: "#diet", label: "Diet" },
    { href: "#cooking-preferences", label: "Cooking" },
    { href: "#macros", label: "Macros" },
    { href: "#stores", label: "Stores" },
    ...(!guest
      ? [
          { href: "#store-cards", label: "Cards" },
          { href: "#notifications", label: "Emails" },
          { href: "#billing", label: "Billing" },
          { href: "#security", label: "Security" },
        ]
      : []),
  ];

  return (
    <div className="fade-up space-y-6">
      {/* Control Sheet Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-dashed border-line pb-5">
        <div>
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-citrus-600">
            <BrandMark size={20} className="p-[1px] ring-1" />
            <span>Control Sheet · Account &amp; Preferences</span>
          </div>
          <h1 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight">Settings</h1>
          <p className="mt-1 font-mono text-xs text-ink-soft">
            {guest ? "Trying GroceryGetter · nothing here is saved to an account yet" : `${user.name} · ${user.email}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={user.isPro ? "badge-green" : "badge-gray"}>
            {user.isPro ? "Pro Member" : guest ? "Guest Pass" : "Free Plan"}
          </span>
          {p.zip && <span className="badge-amber tabular-nums">ZIP {p.zip}</span>}
        </div>
      </div>

      {/* Sticky Section Jump Rail */}
      <nav
        aria-label="Settings sections"
        className="sticky top-[68px] z-20 -mx-1 flex gap-1.5 overflow-x-auto rounded-2xl border border-line-strong/75 bg-surface/95 p-2 shadow-[var(--shadow-card)] backdrop-blur lg:top-3"
      >
        {jumpLinks.map((link) => (
          <a
            key={link.href}
            href={link.href}
            className="chip shrink-0 whitespace-nowrap border-transparent bg-surface-2/80 font-mono text-[11px] uppercase tracking-wider hover:border-leaf-600 hover:bg-leaf-50"
          >
            {link.label}
          </a>
        ))}
      </nav>

      {!guest && <ProfileCard user={{ name: user.name, email: user.email, avatarUrl: user.avatarUrl }} />}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      {/* 01 · Appearance */}
      <section id="appearance" className="card scroll-mt-24 overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="p-5 sm:p-6">
          <SectionHeader
            index="01"
            icon={Palette}
            title="Appearance"
            subtitle="Saved on this device, so your phone and laptop can each have their own."
          />
          <div className="mt-4">
            <ThemePicker />
          </div>
        </div>
      </section>

      {/* 02 · Location and Household */}
      <section id="household" className="card scroll-mt-24 overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="p-5 sm:p-6">
          <SectionHeader
            index="02"
            icon={MapPin}
            title="Location and household"
            subtitle="Controls circular coverage, portions, budget rules, and cook-time limits."
            badge={<span className="price-tag">{fmtMoney(p.weeklyBudgetCents)}/wk</span>}
          />

          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-line bg-surface-2 p-3.5">
              <label className="label">ZIP code</label>
              <input
                className="input font-mono text-base font-bold tracking-[0.2em] tabular-nums"
                inputMode="numeric"
                value={p.zip ?? ""}
                onChange={(e) => setP({ ...p, zip: e.target.value.replace(/\D/g, "").slice(0, 5) })}
              />
            </div>

            <div className="rounded-xl border border-line bg-surface-2 p-3.5">
              <div className="flex items-center justify-between">
                <label className="label mb-0">Radius</label>
                <span className="badge-gray tabular-nums">{p.radiusMiles} mi</span>
              </div>
              <input
                type="range"
                min={1}
                max={15}
                value={p.radiusMiles}
                onChange={(e) => setP({ ...p, radiusMiles: Number(e.target.value) })}
                className="mt-4 w-full accent-leaf-600"
              />
            </div>

            <div className="rounded-xl border border-line bg-surface-2 p-3.5">
              <label className="label">People</label>
              <Stepper value={p.householdSize} min={1} max={12} onChange={(v) => setP({ ...p, householdSize: v })} />
            </div>

            <div className="rounded-xl border border-line bg-surface-2 p-3.5">
              <label className="label">Meals per day</label>
              <div className="mt-1.5 flex gap-1.5">
                {[1, 2, 3, 4].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setP({ ...p, mealsPerDay: m })}
                    className={cn("chip flex-1 justify-center font-mono", p.mealsPerDay === m && "chip-on")}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-line-strong/80 bg-surface-2 p-4 sm:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <label className="label mb-0">Weekly budget</label>
                <span className="price-tag">{fmtMoney(p.weeklyBudgetCents)}</span>
              </div>
              <input
                type="range"
                min={2000}
                max={40000}
                step={500}
                value={p.weeklyBudgetCents}
                onChange={(e) => setP({ ...p, weeklyBudgetCents: Number(e.target.value) })}
                className="mt-3 w-full accent-leaf-600"
              />
              <label className="mt-3.5 flex cursor-pointer items-start gap-2.5 rounded-lg border border-dashed border-line bg-surface px-3 py-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={p.hardCap}
                  onChange={(e) => setP({ ...p, hardCap: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-leaf-600"
                />
                <span>
                  <span className="font-semibold">Hard cap: never go over this at the register</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-ink-soft">
                    {p.hardCap
                      ? "Plans are built to keep the amount due at checkout at or under your budget, even if portions or recipes get cheaper. If it can't be done, we say so and show the closest we got."
                      : "Off: your budget is a goal. A plan may run over it, mostly in the first week while you stock staples like oil and spices."}
                  </span>
                </span>
              </label>
            </div>

            <div className="rounded-xl border border-line bg-surface-2 p-3.5">
              <label className="label">Max stores per trip</label>
              <div className="mt-1.5 flex gap-1.5">
                {[1, 2, 3].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setP({ ...p, maxStores: m })}
                    className={cn("chip flex-1 justify-center font-mono", p.maxStores === m && "chip-on")}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between">
                <label className="label mb-0">Max cook time</label>
                <span className="badge-gray tabular-nums">{p.maxPrepMinutes} min</span>
              </div>
              <input
                type="range"
                min={10}
                max={120}
                step={5}
                value={p.maxPrepMinutes}
                onChange={(e) => setP({ ...p, maxPrepMinutes: Number(e.target.value) })}
                className="mt-2.5 w-full accent-leaf-600"
              />
            </div>

            <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-3.5">
              <div>
                <label className="label">Leftovers night</label>
                <div className="mt-1.5 flex items-start gap-2.5">
                  <Toggle checked={p.leftoverNight} onChange={(v) => setP({ ...p, leftoverNight: v })} label="Leftovers night" />
                  <span className="text-xs leading-snug text-ink-soft">Skip one dinner a week and eat what&apos;s in the fridge</span>
                </div>
              </div>
              <div className="border-t border-dashed border-line pt-3">
                <label className="label">Weekend specials</label>
                <div className="mt-1.5 flex items-start gap-2.5">
                  <Toggle checked={p.weekendSpecials} onChange={(v) => setP({ ...p, weekendSpecials: v })} label="Weekend specials" />
                  <span className="text-xs leading-snug text-ink-soft">Let weekend dinners run longer for a steak, roast or braise</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 flex justify-end border-t border-dashed border-line pt-4">
            <button
              type="button"
              className="btn-primary"
              disabled={busy === "loc"}
              onClick={() =>
                save("loc", {
                  zip: p.zip ?? undefined,
                  radiusMiles: p.radiusMiles,
                  householdSize: p.householdSize,
                  mealsPerDay: p.mealsPerDay,
                  weeklyBudgetCents: p.weeklyBudgetCents,
                  maxStores: p.maxStores,
                  maxPrepMinutes: p.maxPrepMinutes,
                  leftoverNight: p.leftoverNight,
                  weekendSpecials: p.weekendSpecials,
                  hardCap: p.hardCap,
                })
              }
            >
              {busy === "loc" ? <Spinner /> : <Save className="h-4 w-4" />}
              Save household settings
            </button>
          </div>
        </div>
      </section>

      {/* 03 · Diet & Allergens */}
      <section id="diet" className="card scroll-mt-24 overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="p-5 sm:p-6">
          <SectionHeader
            index="03"
            icon={Salad}
            title="Diet & allergens"
            subtitle="Allergens save immediately and are enforced across every meal, swap, and ad match."
            badge={
              <span className={savingAllergens > 0 ? "badge-amber" : "badge-green"}>
                {savingAllergens > 0 ? "Saving allergies…" : "Auto-save on"}
              </span>
            }
          />

          <div className="mt-5 space-y-5">
            <div>
              <label className="label">Eating style</label>
              <div className="flex flex-wrap gap-2">
                {DIET_OPTIONS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => toggle("dietTags", d.id)}
                    className={cn("chip", p.dietTags.includes(d.id) && "chip-on")}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ticket-edge p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="label mb-0">Allergens (instant safety save)</label>
                <span className="font-mono text-[11px] font-bold text-leaf-700">
                  {savingAllergens > 0 ? "Saving…" : "Saved as soon as you tap"}
                </span>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {ALLERGEN_OPTIONS.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={p.allergens.includes(d.id)}
                    onClick={() => toggleAllergen(d.id)}
                    className={cn("chip", p.allergens.includes(d.id) && "chip-on")}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-soft">
                Meals with these are taken off this week&apos;s plan, for everyone in your household.
              </p>
            </div>

            <div>
              <label className="label">Won&apos;t eat (comma separated)</label>
              <input
                className="input"
                value={dislikes}
                onChange={(e) => setDislikes(e.target.value)}
                placeholder="mushrooms, cilantro, olives"
              />
            </div>
          </div>

          <div className="mt-5 flex justify-end border-t border-dashed border-line pt-4">
            <button
              type="button"
              className="btn-primary"
              disabled={busy === "diet"}
              onClick={() =>
                save("diet", {
                  dietTags: p.dietTags,
                  allergens: p.allergens,
                  dislikes: dislikes
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            >
              {busy === "diet" ? <Spinner /> : <Save className="h-4 w-4" />}
              Save diet
            </button>
          </div>
        </div>
      </section>

      {/* 04 · Cooking Preferences */}
      <section id="cooking-preferences" className="card scroll-mt-24 overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="p-5 sm:p-6">
          <SectionHeader
            index="04"
            icon={ChefHat}
            title="Cooking preferences"
            subtitle="Shape weekly menus around the food your household actually cooks and your comfort level in the kitchen. Allergens, diet filters, and hard budget caps always stay first."
          />
          <div className="mt-5">
            <CookingPreferencesFields
              value={{
                cuisinePrefs: p.cuisinePrefs ?? [],
                cookingSkill: p.cookingSkill ?? "everyday",
                adventurousness: p.adventurousness ?? "mix",
              }}
              onChange={(next) => setP({ ...p, ...next })}
            />
          </div>
          <div className="mt-5 flex justify-end border-t border-dashed border-line pt-4">
            <button
              type="button"
              className="btn-primary"
              disabled={busy === "cooking"}
              onClick={() =>
                save(
                  "cooking",
                  {
                    cuisinePrefs: p.cuisinePrefs ?? [],
                    cookingSkill: p.cookingSkill ?? "everyday",
                    adventurousness: p.adventurousness ?? "mix",
                  },
                  "Cooking preferences saved. Regenerate your meal plan to apply them.",
                )
              }
            >
              {busy === "cooking" ? <Spinner /> : <Save className="h-4 w-4" />}
              Save cooking preferences
            </button>
          </div>
        </div>
      </section>

      {/* 05 · Macro Targets */}
      <section id="macros" className="card scroll-mt-24 overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="p-5 sm:p-6">
          <SectionHeader
            index="05"
            icon={Dumbbell}
            title="Macro targets"
            subtitle="Per person, per day — averaged across your weekly meal plan."
            badge={<span className={p.macroTargets ? "badge-green" : "badge-gray"}>{p.macroTargets ? "Tracking on" : "Off"}</span>}
          />

          <div className="mt-4 flex flex-wrap gap-2">
            {(
              [
                ["maintain", "Maintain"],
                ["lose", "Lose fat"],
                ["gain", "Build muscle"],
                ["high_protein", "High protein"],
              ] as const
            ).map(([g, l]) => (
              <button
                key={g}
                type="button"
                className="chip"
                onClick={() => setP({ ...p, macroTargets: suggestMacros({ goal: g }) })}
              >
                {l}
              </button>
            ))}
            <button
              type="button"
              className={cn("chip", !p.macroTargets && "chip-on")}
              onClick={() => setP({ ...p, macroTargets: null })}
            >
              No macro tracking
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["calories", "Calories"],
                ["proteinG", "Protein g"],
                ["carbsG", "Carbs g"],
                ["fatG", "Fat g"],
              ] as const
            ).map(([k, l]) => (
              <div key={k} className={cn("rounded-xl border border-line bg-surface-2 p-3", !p.macroTargets && "opacity-55")}>
                <label className="label">{l}</label>
                <input
                  type="number"
                  className="input font-mono text-base font-bold tabular-nums"
                  disabled={!p.macroTargets}
                  value={macros[k]}
                  onChange={(e) => setP({ ...p, macroTargets: { ...macros, [k]: Number(e.target.value) } })}
                />
              </div>
            ))}
          </div>

          <div className="mt-5 flex justify-end border-t border-dashed border-line pt-4">
            <button
              type="button"
              className="btn-primary"
              disabled={busy === "macros"}
              onClick={() => save("macros", { macroTargets: p.macroTargets })}
            >
              {busy === "macros" ? <Spinner /> : <Save className="h-4 w-4" />}
              Save macros
            </button>
          </div>
        </div>
      </section>

      {/* 06 · Stores Near You */}
      <section id="stores" className="card scroll-mt-24 overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <div className="p-5 sm:p-6">
          <SectionHeader
            index="06"
            icon={Store}
            title="Stores near you"
            subtitle="Turn off stores you never go to; the planner and deals pages will ignore them."
            badge={stores ? <span className="badge-gray tabular-nums">{stores.length} found</span> : undefined}
          />

          {!stores ? (
            <div className="py-8 text-center">
              <Spinner className="mx-auto h-5 w-5 text-leaf-700" />
            </div>
          ) : stores.length === 0 ? (
            <p className="mt-4 text-sm text-ink-soft">No stores found yet for this ZIP.</p>
          ) : (
            <ul className="mt-4 divide-y divide-dashed divide-line text-sm">
              {stores.slice(0, 40).map((s) => {
                const on = !p.excludedStoreIds.includes(s.id);
                return (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <span>{s.name}</span>
                        {s.hasCircular && <span className="badge-green">weekly ad</span>}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-ink-soft">
                        {s.locationPrecision === "zip_centroid"
                          ? "street location not confirmed yet"
                          : `${s.distanceMiles.toFixed(1)} mi`}
                        {s.address ? ` · ${s.address}` : ""}
                      </div>
                    </div>
                    <Toggle
                      checked={on}
                      label={`Include ${s.name}`}
                      onChange={(v) => {
                        const ex = v ? p.excludedStoreIds.filter((x) => x !== s.id) : [...p.excludedStoreIds, s.id];
                        setP({ ...p, excludedStoreIds: ex });
                        save("stores", { excludedStoreIds: ex }, v ? `${s.name} included` : `${s.name} excluded`);
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {!guest && (
        <div id="store-cards" className="scroll-mt-24">
          <LoyaltyWallet
            initialCards={cards}
            chains={loyaltyChains}
            nearbyChainSlugs={[...new Set((stores ?? []).map((s) => s.chainSlug))]}
          />
        </div>
      )}

      {!guest && (
        <>
          {/* 07 · Weekly Deals Email */}
          <section id="notifications" className="card scroll-mt-24 overflow-hidden">
            <div className="wood-trim" aria-hidden />
            <div className="p-5 sm:p-6">
              <SectionHeader
                index="07"
                icon={Mail}
                title="Weekly deals email"
                subtitle="Every Wednesday morning after fresh circulars load, we send your top 4 steepest local deals and a one-tap link to plan your week."
                badge={<span className={p.weeklyDigestOptIn ? "badge-green" : "badge-gray"}>{p.weeklyDigestOptIn ? "On" : "Off"}</span>}
              />
              <div className="ticket-edge mt-4 flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-ink">Wednesday &ldquo;New Ads Are Live&rdquo; digest</div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">
                    Sent to <span className="font-mono">{user.email}</span> around 7:00 AM Central when new ads are ready for {p.zip ? `ZIP ${p.zip}` : "your area"}. One email a week, one-click unsubscribe anytime.
                  </p>
                </div>
                <Toggle
                  checked={p.weeklyDigestOptIn}
                  label="Wednesday weekly deals email"
                  onChange={(v) => {
                    setP((cur) => ({ ...cur, weeklyDigestOptIn: v }));
                    save(
                      "digest",
                      { weeklyDigestOptIn: v },
                      v ? "Wednesday deals email turned on" : "Wednesday deals email turned off",
                    );
                  }}
                />
              </div>
            </div>
          </section>

          {/* 08 · Plan and Billing */}
          <section id="billing" className="card scroll-mt-24 overflow-hidden">
            <div className="wood-trim" aria-hidden />
            <div className="p-5 sm:p-6">
              <SectionHeader
                index="08"
                icon={CreditCard}
                title="Plan and billing"
                badge={<span className={user.isPro ? "badge-green" : "badge-amber"}>{user.isPro ? "Pro" : "Free"}</span>}
              />

              <div className="ticket-edge mt-4 p-4 text-sm">
                <p>
                  You&apos;re on <b className="font-bold text-ink">{user.isPro ? "Pro" : "Free"}</b>
                  {user.trialDaysLeft != null ? (
                    <>
                      {" "}
                      (free trial: <b className="font-mono">{user.trialDaysLeft}</b> day{user.trialDaysLeft === 1 ? "" : "s"} left, until {user.trialEndsLabel})
                    </>
                  ) : user.planSource === "admin" ? (
                    " (complimentary)"
                  ) : user.planSource === "sandbox" ? (
                    " (sandbox)"
                  ) : (
                    ""
                  )}
                  .
                </p>
                {user.trialDaysLeft != null && (
                  <p className="mt-1.5 text-xs text-ink-soft">
                    No card needed for the trial. Subscribe now and the trial days you have left stay free; billing starts when the trial ends.
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {(!user.isPro || user.trialDaysLeft != null) && billing !== "off" && (
                  <UpgradeButton label={user.trialDaysLeft != null ? "Keep Pro after the trial · $5/mo" : undefined} />
                )}
                {(!user.isPro || user.trialDaysLeft != null) && yearly && (
                  <UpgradeButton
                    interval="year"
                    variant="secondary"
                    label={`Yearly · ${PRO_YEARLY_LABEL} (save $${PRO_YEARLY_SAVINGS_DOLLARS})`}
                  />
                )}
                {(!user.isPro || user.trialDaysLeft != null) && billing === "off" && (
                  <span className="text-sm text-ink-soft">Pro checkout opens soon.</span>
                )}
                {user.isPro && billing === "stripe" && user.planSource === "stripe" && (
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy === "portal"}
                    onClick={() =>
                      run("portal", async () => {
                        const r = await api<{ url: string }>("/api/billing/portal", { method: "POST" });
                        window.location.href = r.url;
                      })
                    }
                  >
                    {busy === "portal" ? <Spinner /> : <Wallet className="h-4 w-4" />}
                    Manage subscription
                  </button>
                )}
                {user.isPro && user.planSource === "sandbox" && (
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy === "cancel"}
                    onClick={() =>
                      run("cancel", async () => {
                        await api("/api/billing/sandbox", { method: "POST", json: { action: "cancel" } });
                        return "Downgraded to Free";
                      })
                    }
                  >
                    Cancel Pro (sandbox)
                  </button>
                )}
              </div>

              {kroger !== "off" && (
                <div className="mt-5 border-t border-dashed border-line pt-4 text-sm">
                  <div className="font-semibold">Kroger account</div>
                  {kroger === "connected" ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-3">
                      <span className="text-ink-soft">Connected: lists can be sent straight to your Kroger cart.</span>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() =>
                          run("kroger", async () => {
                            await api("/api/integrations/kroger/disconnect", { method: "POST" });
                            return "Kroger disconnected";
                          })
                        }
                      >
                        Disconnect
                      </button>
                    </div>
                  ) : (
                    <a className="btn-secondary btn-sm mt-2" href="/api/integrations/kroger/connect">
                      Connect Kroger
                    </a>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* 08 · Security & Danger Zone */}
          <div id="security" className="grid scroll-mt-24 gap-5 lg:grid-cols-2">
            <section className="card-ledger p-5 sm:p-6">
              <SectionHeader index="09" icon={KeyRound} title="Password" subtitle="Use at least 8 characters." />
              <form
                className="mt-4 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  run("pw", async () => {
                    await api("/api/account/password", { method: "POST", json: pw });
                    setPw({ current: "", next: "" });
                    return "Password changed";
                  });
                }}
              >
                <input
                  className="input"
                  type="password"
                  placeholder="Current password"
                  autoComplete="current-password"
                  value={pw.current}
                  onChange={(e) => setPw({ ...pw, current: e.target.value })}
                  required
                />
                <input
                  className="input"
                  type="password"
                  placeholder="New password (8+ chars)"
                  autoComplete="new-password"
                  minLength={8}
                  value={pw.next}
                  onChange={(e) => setPw({ ...pw, next: e.target.value })}
                  required
                />
                <button type="submit" className="btn-secondary w-full" disabled={busy === "pw"}>
                  {busy === "pw" ? <Spinner /> : "Change password"}
                </button>
              </form>
            </section>

            <section className="card-ledger border-tomato-600/35 bg-tomato-100/20 p-5 sm:p-6">
              <div className="border-b border-dashed border-tomato-600/30 pb-4">
                <div className="font-mono text-[10.5px] font-bold uppercase tracking-[0.16em] text-tomato-600">
                  Danger Zone
                </div>
                <h2 className="mt-0.5 flex items-center gap-2 font-display text-xl font-bold text-tomato-600">
                  <ShieldAlert className="h-4.5 w-4.5" />Delete account
                </h2>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">
                Removes your account, profile, photo and history, and cancels any Pro subscription right away. If you&apos;re the last member, the household&apos;s lists, pantry, plans, receipt scans and share pages go too; otherwise they stay with the others, so delete any scan or share page you want gone first.{" "}
                <Link href="/privacy#retention" className="font-semibold text-ink underline underline-offset-2">
                  What gets deleted
                </Link>
              </p>
              <button
                type="button"
                className="btn-danger mt-4"
                disabled={busy === "del"}
                onClick={() => {
                  if (confirm("Delete your account permanently?")) {
                    run("del", async () => {
                      await api("/api/account/delete", { method: "POST" });
                      router.push("/");
                      router.refresh();
                    });
                  }
                }}
              >
                <Trash2 className="h-4 w-4" />
                Delete my account
              </button>
            </section>
          </div>
        </>
      )}
    </div>
  );
}