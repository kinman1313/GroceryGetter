"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { Spinner, cn } from "./ui";

export function UpgradeButton({ className, label = "Upgrade to Pro · $5/mo", signedIn = true, interval = "month", variant = "primary" }: { className?: string; label?: string; signedIn?: boolean; interval?: "month" | "year"; variant?: "primary" | "secondary" }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  async function go() {
    if (!signedIn) { router.push("/signup?next=/pricing"); return; }
    setBusy(true); setErr(null);
    try {
      const r = await api<{ url: string; sandbox?: boolean }>("/api/billing/checkout", { method: "POST", json: { interval } });
      if (r.url.startsWith("http")) window.location.href = r.url; else { router.push(r.url); router.refresh(); }
    } catch (e) { setErr(e instanceof ApiError ? e.message : "Checkout failed"); setBusy(false); }
  }
  return (
    <div>
      <button onClick={go} disabled={busy} className={cn(variant === "primary" ? "btn-primary" : "btn-secondary", className)}>{busy ? <Spinner /> : <Sparkles className="h-4 w-4" />}{label}</button>
      {err && <p className="mt-2 text-xs text-tomato-600">{err}</p>}
    </div>
  );
}

export function UpgradeGate({ feature, trialEnded = false, children }: { feature: string; trialEnded?: boolean; children?: React.ReactNode }) {
  return (
    <div className="card overflow-hidden">
      <div className="bg-gradient-to-br from-banner to-banner-2 p-8 text-on-banner">
        <div className="inline-flex items-center gap-2 rounded-full bg-on-banner/15 px-3 py-1 text-xs font-semibold"><Sparkles className="h-3.5 w-3.5" />{trialEnded ? "Your free trial has ended" : "Pro feature"}</div>
        <h2 className="mt-4 text-2xl font-bold">{feature}</h2>
        {trialEnded && <p className="mt-2 max-w-xl text-sm font-semibold">Thanks for trying Pro for 4 weeks. Keep your weekly plans coming for $5 a month; your deals, list and pantry stay free either way.</p>}
        <p className="mt-2 max-w-xl text-sm text-on-banner/80">Pro turns this week&apos;s circulars into a 7-day menu that hits your macros and budget, then hands you an aisle-by-aisle list for each store. Every plan shows its estimated savings against regular prices, so you can see what Pro is earning you.</p>
        <div className="mt-6"><UpgradeButton className="bg-on-banner text-banner hover:bg-on-banner hover:opacity-90" /></div>
      </div>
      {children && <div className="p-6">{children}</div>}
    </div>
  );
}
