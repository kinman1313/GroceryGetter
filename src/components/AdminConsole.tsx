"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Upload, Plus, Trash2, Power, History, Download, Users } from "lucide-react";
import type { Sponsorship } from "@/db/schema";
import type { adminOverview } from "@/lib/services/admin";
import { api, ApiError, fmtMoney, timeAgo } from "@/lib/client";
import { Alert, Card, Spinner, Stat, Toggle, cn } from "./ui";

type Overview = Awaited<ReturnType<typeof adminOverview>>;
type Props = { overview: Overview; sponsorships: Sponsorship[]; products: { id: string; name: string }[]; config: { ai: boolean; stripe: boolean; billing: "stripe" | "sandbox" | "off"; kroger: boolean; instacart: string; walmart: boolean; mode: string; db: string } };

const STATUS_BADGE: Record<"admin" | "pro" | "trial" | "free", string> = {
  admin: "badge-amber",
  pro: "badge-green",
  trial: "badge-amber",
  free: "badge-gray",
};

export function AdminConsole({ overview: o, sponsorships: initialSponsors, products, config }: Props) {
  const router = useRouter();
  const [rosterTab, setRosterTab] = useState<"users" | "guests">("users");
  const [zip, setZip] = useState("");
  const [sources, setSources] = useState<string[]>(["flipp", "kroger"]);
  const [log, setLog] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [sponsors, setSponsors] = useState(initialSponsors);
  const [form, setForm] = useState({ sponsorName: "", brand: "", canonicalId: products[0]?.id ?? "", boostWeight: 0.15, cpmCents: 800, days: 30 });
  const [flyer, setFlyer] = useState({ chain: "", zip: "" });
  const run = async (key: string, fn: () => Promise<string | void>) => { setBusy(key); setMsg(null); try { const t = await fn(); if (t) setMsg({ tone: "success", text: t }); router.refresh(); } catch (e) { setMsg({ tone: "error", text: e instanceof ApiError ? e.message : (e as Error).message }); } finally { setBusy(null); } };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Operations</h1>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Users" value={o.users.total} hint={`${o.users.pro} paid pro · ${o.users.trial} on trial · +${o.users.newWeek} this week`} />
        <Stat label="Active deals" value={o.deals.active} hint={`${o.deals.matched} matched · ${o.deals.zips} ZIPs`} />
        <Stat label="Plans" value={o.plans.total} hint={`${o.plans.week} this week`} />
        <Stat label="Trips" value={o.trips.total} hint={`${fmtMoney(o.trips.savingsCents)} saved`} tone="green" />
        <Stat label="Cart clicks" value={Object.values(o.affiliate).reduce((a, p) => a + p.clicks, 0)} hint={`est. ${fmtMoney(Object.values(o.affiliate).reduce((a, p) => a + p.commissionCents, 0))} commission on attributed clicks · ${Object.entries(o.affiliate).map(([k, p]) => `${k} ${p.clicks}`).join(", ") || "none yet"}`} />
        <Stat label="Deal votes" value={o.votes.total} hint={`${o.votes.day} today`} />
        <Stat label="Trying it" value={o.guests.active} hint={`${o.guests.newWeek} started this week · no account yet, not counted as users`} />
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-bold"><Users className="h-4 w-4 text-leaf-700" />Users &amp; trials</h2>
            <p className="mt-0.5 text-xs text-ink-soft">Signed-up accounts newest first. Active &ldquo;Try it free&rdquo; guests are kept in their own tab.</p>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <button type="button" className={cn("chip", rosterTab === "users" && "chip-on")} onClick={() => setRosterTab("users")}>Accounts ({o.userList.length})</button>
            <button type="button" className={cn("chip", rosterTab === "guests" && "chip-on")} onClick={() => setRosterTab("guests")}>Trying it ({o.guests.active})</button>
          </div>
        </div>

        {rosterTab === "users" ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="text-left text-xs text-ink-soft">
                <tr>
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">ZIP</th>
                  <th className="py-2 pr-3 text-right">Plans</th>
                  <th className="py-2 pr-3">Signed up</th>
                  <th className="py-2 text-right">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {o.userList.map((u) => (
                  <tr key={u.id} className="border-t border-line">
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-ink">{u.name}</div>
                      <a href={`mailto:${u.email}`} className="text-xs text-ink-soft underline-offset-2 hover:text-ink hover:underline">{u.email}</a>
                    </td>
                    <td className="py-2.5 pr-3"><span className={STATUS_BADGE[u.statusKind]}>{u.statusLabel}</span></td>
                    <td className="py-2.5 pr-3 font-mono text-xs">
                      {u.zip ?? "—"}
                      {!u.onboarded && <div className="font-sans text-[11px] text-ink-soft">not onboarded</div>}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{u.plans}</td>
                    <td className="py-2.5 pr-3 text-xs text-ink-soft" suppressHydrationWarning>
                      {new Date(u.createdAt).toLocaleDateString()}
                      <div className="text-[11px]">{timeAgo(u.createdAt)}</div>
                    </td>
                    <td className="py-2.5 text-right text-xs text-ink-soft" suppressHydrationWarning>
                      {u.lastSeenAt ? timeAgo(u.lastSeenAt) : "—"}
                    </td>
                  </tr>
                ))}
                {!o.userList.length && (
                  <tr><td colSpan={6} className="py-6 text-center text-xs text-ink-soft">No accounts yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-left text-xs text-ink-soft">
                <tr>
                  <th className="py-2 pr-3">Guest</th>
                  <th className="py-2 pr-3">ZIP</th>
                  <th className="py-2 pr-3 text-right">Plans</th>
                  <th className="py-2 pr-3">Started</th>
                  <th className="py-2 text-right">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {o.guestList.map((g) => (
                  <tr key={g.id} className="border-t border-line">
                    <td className="py-2 pr-3 font-mono text-xs text-ink-soft">guest-{g.id.slice(-6)}</td>
                    <td className="py-2 pr-3 font-mono text-xs">
                      {g.zip ?? "—"}
                      {!g.onboarded && <span className="ml-1.5 font-sans text-[11px] text-ink-soft">(not onboarded)</span>}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{g.plans}</td>
                    <td className="py-2 pr-3 text-xs text-ink-soft" suppressHydrationWarning>{timeAgo(g.createdAt)}</td>
                    <td className="py-2 text-right text-xs text-ink-soft" suppressHydrationWarning>{g.lastSeenAt ? timeAgo(g.lastSeenAt) : "—"}</td>
                  </tr>
                ))}
                {!o.guestList.length && (
                  <tr><td colSpan={5} className="py-6 text-center text-xs text-ink-soft">No active guest sessions.</td></tr>
                )}
              </tbody>
            </table>
            {o.guests.active > o.guestList.length && (
              <p className="mt-2 text-xs text-ink-soft">Showing the {o.guestList.length} most recently active of {o.guests.active} guest sessions.</p>
            )}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-bold">Configuration</h2>
        <div className="mt-2 flex flex-wrap gap-2 text-xs">{Object.entries({ "Deal source": config.mode, Database: config.db, "AI planner": config.ai ? "on" : "off (deterministic)", Billing: config.billing === "stripe" ? "Stripe" : config.billing === "sandbox" ? "sandbox (free upgrades)" : "off (no Stripe keys)", Kroger: config.kroger ? "on" : "off", "Instacart API": config.instacart || "search link (earns nothing)", "Walmart affiliate": config.walmart ? "on" : "off" }).map(([k, v]) => <span key={k} className="chip"><b>{k}:</b>&nbsp;{v}</span>)}</div>
        <div className="mt-3 text-xs text-ink-soft">Funnel (7d): {Object.entries(o.funnel).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ") || "no events yet"}</div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-bold"><History className="h-4 w-4 text-leaf-700" />Price history</h2>
            <p className="mt-1 text-xs text-ink-soft">Every real price from every ad, kept permanently (sample ads excluded). Regular prices are learned from it once a store has 3+ weeks of prices for a product.</p>
          </div>
          <a className="btn-secondary" href="/api/admin/price-history" download><Download className="h-4 w-4" />Download CSV</a>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Prices recorded" value={o.priceHistory.observations.toLocaleString()} hint={`${o.priceHistory.matched.toLocaleString()} matched · ${o.priceHistory.withPrintedRegular.toLocaleString()} with a printed regular price`} />
          <Stat label="Weeks" value={o.priceHistory.weeks} hint={o.priceHistory.firstWeek ? `${o.priceHistory.firstWeek} → ${o.priceHistory.lastWeek}` : "none yet"} />
          <Stat label="Products" value={o.priceHistory.products} hint="catalog items with a price" />
          <Stat label="Chains" value={o.priceHistory.chains} hint={`${o.priceHistory.regions} regions (ZIP3)`} />
        </div>
        {o.priceHistory.byChain.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5 text-xs">{o.priceHistory.byChain.map((c) => <span key={c.chainName} className="chip">{c.chainName} · {c.observations.toLocaleString()} · {c.weeks} wk</span>)}</div>}
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-sm font-semibold">Government benchmarks</h3>
          <p className="mt-1 text-xs text-ink-soft">Regional averages kept apart from store prices. Collecting and using are separate switches (BENCHMARKS_BLS / BENCHMARKS_USDA collect; BENCHMARK_TYPICAL_PRICES / BENCHMARK_SALE_PRICES use).</p>
          <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="BLS typical prices" value={o.benchmarks.bls.products} hint={`${o.benchmarks.bls.collecting ? "collecting" : "off"} · ${o.benchmarks.bls.latestPeriod ?? "no data"}${o.benchmarks.bls.fetchedAt ? ` · pulled ${timeAgo(o.benchmarks.bls.fetchedAt)}` : ""}`} />
            <Stat label="USDA ad averages" value={o.benchmarks.usda.products} hint={`${o.benchmarks.usda.collecting ? "collecting" : "off"} · ${o.benchmarks.usda.latestPeriod ?? "no data"}${o.benchmarks.usda.fetchedAt ? ` · pulled ${timeAgo(o.benchmarks.usda.fetchedAt)}` : ""}`} />
            <Stat label="Typical price from BLS" value={o.benchmarks.usingTypical ? "On" : "Off"} hint="savings fallback + non-sale items" />
            <Stat label="USDA ad average shown" value={o.benchmarks.usingSale ? "On" : "Off"} hint="beside matching deals" />
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="flex items-center gap-2 font-bold"><Play className="h-4 w-4 text-leaf-700" />Run ingestion</h2>
          <p className="mt-1 text-xs text-ink-soft">Fetches circulars for a ZIP now (the Tuesday-night cron does this for every active ZIP).</p>
          <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); run("ingest", async () => { const r = await api<{ status: string; circulars: number; deals: number; matched: number; error: string | null; log: string[] }>("/api/admin/ingest", { method: "POST", json: { zip, sources } }); setLog(r.log); return `${r.status}: ${r.circulars} circulars, ${r.deals} deals, ${r.matched} matched${r.error ? ` · ${r.error}` : ""}`; }); }}>
            <input className="input w-28 tracking-widest" placeholder="ZIP" value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, "").slice(0, 5))} />
            {(config.mode === "live" ? ["flipp", "kroger"] : ["flipp", "kroger", "demo"]).map((s) => <button type="button" key={s} className={cn("chip", sources.includes(s) && "chip-on")} onClick={() => setSources(sources.includes(s) ? sources.filter((x) => x !== s) : [...sources, s])}>{s}</button>)}
            <button className="btn-primary" disabled={busy === "ingest" || zip.length !== 5}>{busy === "ingest" ? <Spinner /> : <Play className="h-4 w-4" />}Run</button>
          </form>
          {log && <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-[#0b120e] p-3 text-[11px] leading-relaxed text-[#dfe7e2]">{log.join("\n")}</pre>}
          <h3 className="mt-5 text-sm font-bold">Recent runs</h3>
          <ul className="mt-2 max-h-56 divide-y divide-line overflow-auto text-xs">{o.runs.map((r) => <li key={r.id} className="flex justify-between gap-2 py-1.5"><span>{r.zip} · {r.trigger} · <span className={cn(r.status === "success" ? "text-leaf-700" : r.status === "running" ? "text-citrus-600" : "text-tomato-600")}>{r.status}</span></span><span className="text-ink-soft">{r.circularsSeen} circ · {r.dealsUpserted} deals · {timeAgo(r.startedAt)}</span></li>)}</ul>
          <h3 className="mt-5 text-sm font-bold">Live ZIPs</h3>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">{o.circulars.map((c) => <span key={c.zip} className="chip">{c.zip} · {c.n} circulars · {timeAgo(c.latest)}</span>)}</div>
        </Card>
        <Card>
          <h2 className="flex items-center gap-2 font-bold"><Upload className="h-4 w-4 text-leaf-700" />Upload a PDF / image flyer</h2>
          <p className="mt-1 text-xs text-ink-soft">For independent grocers that are not on any circular network. Text PDFs are parsed directly; images are OCR&apos;d.</p>
          <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); run("flyer", async () => { const res = await fetch("/api/admin/flyer", { method: "POST", body: fd }); const j = await res.json(); if (!res.ok) throw new Error(j.error || "Upload failed"); setLog(j.log); return `Parsed ${j.parsedItems} items via ${j.method}; ${j.dealsUpserted ?? j.deals ?? 0} deals upserted, ${j.matched ?? 0} matched.`; }); }}>
            <div className="grid grid-cols-2 gap-2"><input name="chain" className="input" placeholder="Store name (e.g. Pete's Fresh Market)" value={flyer.chain} onChange={(e) => setFlyer({ ...flyer, chain: e.target.value })} required /><input name="zip" className="input tracking-widest" placeholder="ZIP" value={flyer.zip} onChange={(e) => setFlyer({ ...flyer, zip: e.target.value.replace(/\D/g, "").slice(0, 5) })} required /></div>
            <input name="file" type="file" accept="application/pdf,image/*" className="input" required />
            <button className="btn-secondary" disabled={busy === "flyer"}>{busy === "flyer" ? <Spinner /> : <Upload className="h-4 w-4" />}Upload and ingest</button>
          </form>
        </Card>
      </div>

      <Card>
        <h2 className="font-bold">CPG sponsorships</h2>
        <p className="mt-1 text-xs text-ink-soft">A sponsor is only shown on a list when its own product (its brand named in the ad) is the cheapest offer for that item; on an exact price tie it wins. Shoppers never pay more because of a sponsor. Impressions count each time it lands on a generated list.</p>
        <form className="mt-3 grid gap-2 md:grid-cols-7" onSubmit={(e) => { e.preventDefault(); run("sponsor", async () => { const now = Date.now(); const r = await api<{ sponsorship: Sponsorship }>("/api/admin/sponsorships", { method: "POST", json: { sponsorName: form.sponsorName, brand: form.brand, canonicalId: form.canonicalId, boostWeight: form.boostWeight, cpmCents: form.cpmCents, startsAt: now, endsAt: now + form.days * 86400000, active: true } }); setSponsors([r.sponsorship, ...sponsors]); return "Sponsorship created"; }); }}>
          <input className="input" placeholder="Sponsor company" value={form.sponsorName} onChange={(e) => setForm({ ...form, sponsorName: e.target.value })} required />
          <input className="input" placeholder="Brand shown" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} required />
          <select className="input" value={form.canonicalId} onChange={(e) => setForm({ ...form, canonicalId: e.target.value })}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <label className="text-xs">Boost<input type="number" step="0.01" min={0} max={0.5} className="input" value={form.boostWeight} onChange={(e) => setForm({ ...form, boostWeight: Number(e.target.value) })} /></label>
          <label className="text-xs">CPM ¢ / days<div className="flex gap-1"><input type="number" className="input" value={form.cpmCents} onChange={(e) => setForm({ ...form, cpmCents: Number(e.target.value) })} /><input type="number" className="input" value={form.days} onChange={(e) => setForm({ ...form, days: Number(e.target.value) })} /></div></label>
          <button className="btn-primary self-end" disabled={busy === "sponsor"}>{busy === "sponsor" ? <Spinner /> : <Plus className="h-4 w-4" />}Add</button>
        </form>
        <table className="mt-4 w-full text-sm"><thead className="text-left text-xs text-ink-soft"><tr><th className="py-1">Brand</th><th>Product</th><th>Boost</th><th>Parity</th><th>CPM</th><th>Impr.</th><th>Window</th><th></th></tr></thead>
          <tbody>{sponsors.map((s) => <tr key={s.id} className="border-t border-line"><td className="py-2"><b>{s.brand}</b><div className="text-xs text-ink-soft">{s.sponsorName}</div></td><td>{products.find((p) => p.id === s.canonicalId)?.name ?? s.canonicalId}</td><td>{s.boostWeight}</td><td className="text-xs text-ink-soft">Only when cheapest</td><td>{fmtMoney(s.cpmCents)}</td><td>{s.impressions} <span className="text-xs text-ink-soft">({fmtMoney(Math.round((s.impressions * s.cpmCents) / 1000))})</span></td><td className="text-xs text-ink-soft">{new Date(s.startsAt).toLocaleDateString()} → {new Date(s.endsAt).toLocaleDateString()}</td>
            <td className="text-right"><div className="inline-flex items-center gap-2"><Toggle checked={s.active} label="Active" onChange={(v) => run(s.id, async () => { const r = await api<{ sponsorship: Sponsorship }>(`/api/admin/sponsorships/${s.id}`, { method: "PATCH", json: { active: v } }); setSponsors(sponsors.map((x) => (x.id === s.id ? r.sponsorship : x))); })} /><button className="btn-ghost p-1.5 text-tomato-600" onClick={() => run(s.id, async () => { await api(`/api/admin/sponsorships/${s.id}`, { method: "DELETE" }); setSponsors(sponsors.filter((x) => x.id !== s.id)); })} aria-label="Delete"><Trash2 className="h-4 w-4" /></button></div></td></tr>)}
          {!sponsors.length && <tr><td colSpan={8} className="py-4 text-center text-xs text-ink-soft"><Power className="mr-1 inline h-3.5 w-3.5" />No sponsorships yet.</td></tr>}</tbody></table>
      </Card>
    </div>
  );
}