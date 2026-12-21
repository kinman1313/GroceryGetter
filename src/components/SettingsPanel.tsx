"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Save, CreditCard, KeyRound, Trash2, Store, MapPin, Dumbbell, Salad, Palette, ChefHat } from "lucide-react";
import type { Profile } from "@/db/schema";
import { api, ApiError, fmtMoney } from "@/lib/client";
import { Alert, Card, Spinner, Toggle, cn } from "./ui";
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

type StoreRow = { id: string; chainSlug: string; name: string; chainName: string; distanceMiles: number; locationPrecision?: "exact" | "zip_centroid"; hasCircular: boolean; excluded: boolean; address: string | null };
type Props = { profile: Profile; user: { email: string; name: string; avatarUrl: string | null; plan: string; planSource: string; isPro: boolean; trialDaysLeft: number | null; trialEndsLabel: string | null }; billing: "stripe" | "sandbox" | "off"; yearly?: boolean; cards: LoyaltyCardView[]; loyaltyChains: { slug: string; name: string; program: string }[]; kroger: "off" | "available" | "connected"; guest?: boolean };

export function SettingsPanel({ profile, user, billing, yearly = false, cards, loyaltyChains, kroger, guest = false }: Props) {
  const router = useRouter();
  const [p, setP] = useState(profile);
  const [dislikes, setDislikes] = useState(profile.dislikes.join(", "));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);
  const [stores, setStores] = useState<StoreRow[] | null>(null);
  const [pw, setPw] = useState({ current: "", next: "" });
  useEffect(() => { api<{ stores: StoreRow[] }>("/api/stores").then((r) => setStores(r.stores)).catch(() => setStores([])); }, [p.zip, p.radiusMiles]);

  const run = async (key: string, fn: () => Promise<string | void>) => { setBusy(key); setMsg(null); try { const t = await fn(); setMsg({ tone: "success", text: t || "Saved" }); router.refresh(); } catch (e) { setMsg({ tone: "error", text: e instanceof ApiError ? e.message : "Something went wrong" }); } finally { setBusy(null); } };
  const save = (key: string, patch: Record<string, unknown>, done?: string) => run(key, async () => {
    const r = await api<{ profile: Profile; ingest: { ran: boolean } | null; allergenFix?: { replaced: string[]; removed: string[] } | null }>("/api/profile", { method: "PUT", json: patch });
    // An allergy tap only touches allergies, so unsaved edits elsewhere on the page are kept.
    setP((cur) => (key === "allergens" ? { ...cur, allergens: r.profile.allergens } : r.profile));
    const fix = r.allergenFix;
    if (fix) return `Saved. This week's plan was updated for your allergies${fix.replaced.length ? `: replaced ${fix.replaced.join(", ")}` : ""}${fix.removed.length ? `${fix.replaced.length ? ";" : ":"} removed ${fix.removed.join(", ")} (no safe swap was available)` : ""}.`;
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
        const r = await api<{ profile: Profile; allergenFix?: { replaced: string[]; removed: string[] } | null }>("/api/profile", { method: "PUT", json: { allergens: sending } });
        // Only adopt the server's list if the shopper has not tapped again since this save started.
        if (allergenSel.current === sending) setP((c) => ({ ...c, allergens: r.profile.allergens }));
        const fix = r.allergenFix;
        setMsg({ tone: "success", text: fix ? `Saved. This week's plan was updated for your allergies${fix.replaced.length ? `: replaced ${fix.replaced.join(", ")}` : ""}${fix.removed.length ? `${fix.replaced.length ? ";" : ":"} removed ${fix.removed.join(", ")} (no safe swap was available)` : ""}.` : "Allergies saved" });
        router.refresh();
      } catch (e) {
        setMsg({ tone: "error", text: `${e instanceof ApiError ? e.message : "Something went wrong"} Your allergy selection was not saved; tap again to retry.` });
      } finally { setSavingAllergens((n) => n - 1); }
    });
  };
  const toggle = (k: "dietTags", id: string) => setP({ ...p, [k]: p[k].includes(id) ? p[k].filter((x) => x !== id) : [...p[k], id] });
  const macros = p.macroTargets ?? suggestMacros({ goal: "maintain" });

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold">Settings</h1><p className="text-sm text-ink-soft">{guest ? "Trying GroceryGetter: nothing here is saved to an account yet." : `${user.name} · ${user.email}`}</p></div>
      {!guest && <ProfileCard user={{ name: user.name, email: user.email, avatarUrl: user.avatarUrl }} />}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <Card as="section">
        <h2 id="appearance" className="flex items-center gap-2 font-bold"><Palette className="h-4 w-4 text-leaf-700" />Appearance</h2>
        <p className="mt-1 text-sm text-ink-soft">Saved on this device, so your phone and laptop can each have their own.</p>
        <div className="mt-4"><ThemePicker /></div>
      </Card>

      <Card as="section">
        <h2 className="flex items-center gap-2 font-bold"><MapPin className="h-4 w-4 text-leaf-700" />Location and household</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div><label className="label">ZIP code</label><input className="input tracking-widest" inputMode="numeric" value={p.zip ?? ""} onChange={(e) => setP({ ...p, zip: e.target.value.replace(/\D/g, "").slice(0, 5) })} /></div>
          <div><label className="label">Radius: {p.radiusMiles} mi</label><input type="range" min={1} max={15} value={p.radiusMiles} onChange={(e) => setP({ ...p, radiusMiles: Number(e.target.value) })} className="mt-3 w-full accent-leaf-600" /></div>
          <div><label className="label">People</label><Stepper value={p.householdSize} min={1} max={12} onChange={(v) => setP({ ...p, householdSize: v })} /></div>
          <div><label className="label">Meals per day</label><div className="flex gap-1.5">{[1, 2, 3, 4].map((m) => <button key={m} type="button" onClick={() => setP({ ...p, mealsPerDay: m })} className={cn("chip", p.mealsPerDay === m && "chip-on")}>{m}</button>)}</div></div>
          <div><label className="label">Weekly budget: {fmtMoney(p.weeklyBudgetCents)}</label><input type="range" min={2000} max={40000} step={500} value={p.weeklyBudgetCents} onChange={(e) => setP({ ...p, weeklyBudgetCents: Number(e.target.value) })} className="mt-3 w-full accent-leaf-600" />
            <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" checked={p.hardCap} onChange={(e) => setP({ ...p, hardCap: e.target.checked })} className="mt-0.5 h-4 w-4 accent-leaf-600" /><span><span className="font-medium">Hard cap: never go over this at the register</span><span className="block text-xs text-ink-soft">{p.hardCap ? "Plans are built to keep the amount due at checkout at or under your budget, even if portions or recipes get cheaper. If it can't be done, we say so and show the closest we got." : "Off: your budget is a goal. A plan may run over it, mostly in the first week while you stock staples like oil and spices."}</span></span></label>
          </div>
          <div><label className="label">Max stores per trip</label><div className="flex gap-1.5">{[1, 2, 3].map((m) => <button key={m} type="button" onClick={() => setP({ ...p, maxStores: m })} className={cn("chip", p.maxStores === m && "chip-on")}>{m}</button>)}</div></div>
          <div><label className="label">Max cook time: {p.maxPrepMinutes} min</label><input type="range" min={10} max={120} step={5} value={p.maxPrepMinutes} onChange={(e) => setP({ ...p, maxPrepMinutes: Number(e.target.value) })} className="mt-3 w-full accent-leaf-600" /></div>
          <div><label className="label">Leftovers night</label><div className="mt-2 flex items-center gap-2"><Toggle checked={p.leftoverNight} onChange={(v) => setP({ ...p, leftoverNight: v })} label="Leftovers night" /><span className="text-xs text-ink-soft">Skip one dinner a week and eat what&apos;s in the fridge</span></div></div>
          <div><label className="label">Weekend specials</label><div className="mt-2 flex items-center gap-2"><Toggle checked={p.weekendSpecials} onChange={(v) => setP({ ...p, weekendSpecials: v })} label="Weekend specials" /><span className="text-xs text-ink-soft">Let weekend dinners run longer for a steak, roast or braise</span></div></div>
        </div>
        <button className="btn-primary mt-4" disabled={busy === "loc"} onClick={() => save("loc", { zip: p.zip ?? undefined, radiusMiles: p.radiusMiles, householdSize: p.householdSize, mealsPerDay: p.mealsPerDay, weeklyBudgetCents: p.weeklyBudgetCents, maxStores: p.maxStores, maxPrepMinutes: p.maxPrepMinutes, leftoverNight: p.leftoverNight, weekendSpecials: p.weekendSpecials, hardCap: p.hardCap })}>{busy === "loc" ? <Spinner /> : <Save className="h-4 w-4" />}Save</button>
      </Card>

      <Card as="section">
        <h2 className="flex items-center gap-2 font-bold"><Salad className="h-4 w-4 text-leaf-700" />Diet</h2>
        <div className="mt-3"><label className="label">Eating style</label><div className="flex flex-wrap gap-1.5">{DIET_OPTIONS.map((d) => <button key={d.id} type="button" onClick={() => toggle("dietTags", d.id)} className={cn("chip", p.dietTags.includes(d.id) && "chip-on")}>{d.label}</button>)}</div></div>
        <div className="mt-3"><label className="label">Allergens</label><div className="flex flex-wrap gap-1.5">{ALLERGEN_OPTIONS.map((d) => <button key={d.id} type="button" aria-pressed={p.allergens.includes(d.id)} onClick={() => toggleAllergen(d.id)} className={cn("chip", p.allergens.includes(d.id) && "chip-on")}>{d.label}</button>)}</div><p className="mt-1 text-xs text-ink-soft">{savingAllergens > 0 ? "Saving…" : "Saved as soon as you tap."} Meals with these are taken off this week&apos;s plan, for everyone in your household.</p></div>
        <div className="mt-3"><label className="label">Won&apos;t eat (comma separated)</label><input className="input" value={dislikes} onChange={(e) => setDislikes(e.target.value)} /></div>
        <button className="btn-primary mt-4" disabled={busy === "diet"} onClick={() => save("diet", { dietTags: p.dietTags, allergens: p.allergens, dislikes: dislikes.split(",").map((s) => s.trim()).filter(Boolean) })}>{busy === "diet" ? <Spinner /> : <Save className="h-4 w-4" />}Save</button>
      </Card>

      <Card as="section">
        <h2 id="cooking-preferences" className="flex items-center gap-2 font-bold"><ChefHat className="h-4 w-4 text-leaf-700" />Cooking preferences</h2>
        <p className="mt-1 text-sm text-ink-soft">Shape weekly menus around the food your household actually cooks and your comfort level in the kitchen. Allergens, diet filters, and hard budget caps always stay first.</p>
        <div className="mt-4">
          <CookingPreferencesFields
            value={{ cuisinePrefs: p.cuisinePrefs ?? [], cookingSkill: p.cookingSkill ?? "everyday", adventurousness: p.adventurousness ?? "mix" }}
            onChange={(next) => setP({ ...p, ...next })}
          />
        </div>
        <button
          className="btn-primary mt-5"
          disabled={busy === "cooking"}
          onClick={() =>
            save(
              "cooking",
              { cuisinePrefs: p.cuisinePrefs ?? [], cookingSkill: p.cookingSkill ?? "everyday", adventurousness: p.adventurousness ?? "mix" },
              "Cooking preferences saved. Regenerate your meal plan to apply them.",
            )
          }
        >
          {busy === "cooking" ? <Spinner /> : <Save className="h-4 w-4" />}Save
        </button>
      </Card>

      <Card as="section">
        <h2 className="flex items-center gap-2 font-bold"><Dumbbell className="h-4 w-4 text-leaf-700" />Macro targets <span className="text-xs font-normal text-ink-soft">per person, per day</span></h2>
        <div className="mt-3 flex flex-wrap gap-1.5">{([["maintain", "Maintain"], ["lose", "Lose fat"], ["gain", "Build muscle"], ["high_protein", "High protein"]] as const).map(([g, l]) => <button key={g} type="button" className="chip" onClick={() => setP({ ...p, macroTargets: suggestMacros({ goal: g }) })}>{l}</button>)}<button type="button" className="chip" onClick={() => setP({ ...p, macroTargets: null })}>No macro tracking</button></div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{([["calories", "Calories"], ["proteinG", "Protein g"], ["carbsG", "Carbs g"], ["fatG", "Fat g"]] as const).map(([k, l]) => <div key={k}><label className="label">{l}</label><input type="number" className="input" disabled={!p.macroTargets} value={macros[k]} onChange={(e) => setP({ ...p, macroTargets: { ...macros, [k]: Number(e.target.value) } })} /></div>)}</div>
        <button className="btn-primary mt-4" disabled={busy === "macros"} onClick={() => save("macros", { macroTargets: p.macroTargets })}>{busy === "macros" ? <Spinner /> : <Save className="h-4 w-4" />}Save</button>
      </Card>

      <Card as="section">
        <h2 className="flex items-center gap-2 font-bold"><Store className="h-4 w-4 text-leaf-700" />Stores near you</h2>
        <p className="mt-1 text-sm text-ink-soft">Turn off stores you never go to; the planner and deals pages will ignore them.</p>
        {!stores ? <div className="py-6 text-center"><Spinner className="mx-auto h-5 w-5" /></div> : stores.length === 0 ? <p className="mt-3 text-sm text-ink-soft">No stores found yet for this ZIP.</p> : (
          <ul className="mt-3 divide-y divide-line text-sm">{stores.slice(0, 40).map((s) => { const on = !p.excludedStoreIds.includes(s.id); return <li key={s.id} className="flex items-center justify-between gap-3 py-2"><div><div className="font-medium">{s.name}{s.hasCircular && <span className="badge-green ml-2">weekly ad</span>}</div><div className="text-xs text-ink-soft">{s.locationPrecision === "zip_centroid" ? "street location not confirmed yet" : `${s.distanceMiles.toFixed(1)} mi`}{s.address ? ` · ${s.address}` : ""}</div></div><Toggle checked={on} label={`Include ${s.name}`} onChange={(v) => { const ex = v ? p.excludedStoreIds.filter((x) => x !== s.id) : [...p.excludedStoreIds, s.id]; setP({ ...p, excludedStoreIds: ex }); save("stores", { excludedStoreIds: ex }, v ? `${s.name} included` : `${s.name} excluded`); }} /></li>; })}</ul>
        )}
      </Card>

      {!guest && <div id="store-cards"><LoyaltyWallet initialCards={cards} chains={loyaltyChains} nearbyChainSlugs={[...new Set((stores ?? []).map((s) => s.chainSlug))]} /></div>}

      {!guest && (
        <>
      <Card as="section">
        <h2 id="billing" className="flex items-center gap-2 font-bold"><CreditCard className="h-4 w-4 text-leaf-700" />Plan and billing</h2>
        <p className="mt-1 text-sm">You&apos;re on <b>{user.isPro ? "Pro" : "Free"}</b>{user.trialDaysLeft != null ? <> (free trial: {user.trialDaysLeft} day{user.trialDaysLeft === 1 ? "" : "s"} left, until {user.trialEndsLabel})</> : user.planSource === "admin" ? " (complimentary)" : user.planSource === "sandbox" ? " (sandbox)" : ""}.</p>
        {user.trialDaysLeft != null && <p className="mt-1 text-xs text-ink-soft">No card needed for the trial. Subscribe now and the trial days you have left stay free; billing starts when the trial ends.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {(!user.isPro || user.trialDaysLeft != null) && billing !== "off" && <UpgradeButton label={user.trialDaysLeft != null ? "Keep Pro after the trial · $5/mo" : undefined} />}
          {(!user.isPro || user.trialDaysLeft != null) && yearly && <UpgradeButton interval="year" variant="secondary" label={`Yearly · ${PRO_YEARLY_LABEL} (save $${PRO_YEARLY_SAVINGS_DOLLARS})`} />}
          {(!user.isPro || user.trialDaysLeft != null) && billing === "off" && <span className="text-sm text-ink-soft">Pro checkout opens soon.</span>}
          {user.isPro && billing === "stripe" && user.planSource === "stripe" && <button className="btn-secondary" disabled={busy === "portal"} onClick={() => run("portal", async () => { const r = await api<{ url: string }>("/api/billing/portal", { method: "POST" }); window.location.href = r.url; })}>{busy === "portal" ? <Spinner /> : null}Manage subscription</button>}
          {user.isPro && user.planSource === "sandbox" && <button className="btn-secondary" disabled={busy === "cancel"} onClick={() => run("cancel", async () => { await api("/api/billing/sandbox", { method: "POST", json: { action: "cancel" } }); return "Downgraded to Free"; })}>Cancel Pro (sandbox)</button>}
        </div>
        {kroger !== "off" && <div className="mt-4 border-t border-line pt-4 text-sm"><div className="font-semibold">Kroger account</div>{kroger === "connected" ? <div className="mt-1 flex items-center gap-3"><span className="text-ink-soft">Connected: lists can be sent straight to your Kroger cart.</span><button className="btn-ghost btn-sm" onClick={() => run("kroger", async () => { await api("/api/integrations/kroger/disconnect", { method: "POST" }); return "Kroger disconnected"; })}>Disconnect</button></div> : <a className="btn-secondary btn-sm mt-2" href="/api/integrations/kroger/connect">Connect Kroger</a>}</div>}
      </Card>

      <Card as="section">
        <h2 className="flex items-center gap-2 font-bold"><KeyRound className="h-4 w-4 text-leaf-700" />Password</h2>
        <form className="mt-3 grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); run("pw", async () => { await api("/api/account/password", { method: "POST", json: pw }); setPw({ current: "", next: "" }); return "Password changed"; }); }}>
          <input className="input" type="password" placeholder="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
          <input className="input" type="password" placeholder="New password (8+ chars)" autoComplete="new-password" minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
          <button className="btn-secondary" disabled={busy === "pw"}>{busy === "pw" ? <Spinner /> : "Change password"}</button>
        </form>
      </Card>

      <Card as="section" className="border-tomato-100">
        <h2 className="flex items-center gap-2 font-bold text-tomato-600"><Trash2 className="h-4 w-4" />Delete account</h2>
        <p className="mt-1 text-sm text-ink-soft">Removes your account, profile, photo and history, and cancels any Pro subscription right away. If you&apos;re the last member, the household&apos;s lists, pantry, plans, receipt scans and share pages go too; otherwise they stay with the others, so delete any scan or share page you want gone first. <Link href="/privacy#retention" className="underline">What gets deleted</Link></p>
        <button className="btn-ghost mt-3 text-tomato-600" disabled={busy === "del"} onClick={() => { if (confirm("Delete your account permanently?")) run("del", async () => { await api("/api/account/delete", { method: "POST" }); router.push("/"); router.refresh(); }); }}>Delete my account</button>
      </Card>
        </>
      )}
    </div>
  );
}