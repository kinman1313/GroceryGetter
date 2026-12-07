"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, RefreshCw, LogOut, Users, Receipt, Check } from "lucide-react";
import type { Household, Trip } from "@/db/schema";
import { api, ApiError, fmtMoney, timeAgo } from "@/lib/client";
import { Alert, Avatar, Spinner, Card } from "./ui";

type Member = { userId: string; name: string; email: string; role: string; joinedAt: number; lastSeenAt: number | null; avatarUpdatedAt: number | null };

export function HouseholdPanel({ household, members, trips, me }: { household: Household; members: Member[]; trips: Trip[]; me: string }) {
  const router = useRouter();
  const [name, setName] = useState(household.name);
  const [code, setCode] = useState(household.inviteCode);
  const [join, setJoin] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const run = async (key: string, fn: () => Promise<void>) => { setBusy(key); setMsg(null); try { await fn(); } catch (e) { setMsg({ tone: "error", text: e instanceof ApiError ? e.message : "Something went wrong" }); } finally { setBusy(null); } };
  const inviteUrl = typeof window !== "undefined" ? `${window.location.origin}/signup?invite=${code}` : `/signup?invite=${code}`;
  async function copy() { await navigator.clipboard.writeText(`Join my GroceryGetter household "${name}": ${inviteUrl} (code ${code})`); setCopied(true); setTimeout(() => setCopied(false), 1500); }
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold">Household</h1><p className="text-sm text-ink-soft">Everyone here shares one meal plan, one list and one pantry.</p></div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="flex items-center gap-2 font-bold"><Users className="h-4 w-4 text-leaf-700" />{household.name}</h2>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); run("rename", async () => { await api("/api/household/rename", { method: "POST", json: { name } }); setMsg({ tone: "success", text: "Renamed" }); router.refresh(); }); }}><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /><button className="btn-secondary" disabled={busy === "rename" || name === household.name}>{busy === "rename" ? <Spinner /> : "Rename"}</button></form>
          <ul className="mt-4 divide-y divide-line text-sm">{members.map((m) => <li key={m.userId} className="flex items-center justify-between py-2"><div className="flex items-center gap-3"><Avatar name={m.name} src={m.avatarUpdatedAt ? `/api/avatar/${m.userId}?v=${m.avatarUpdatedAt}` : null} size={32} /><div><div className="font-medium">{m.name}{m.userId === me && <span className="ml-1 text-xs text-ink-soft">(you)</span>}</div><div className="text-xs text-ink-soft">{m.email}</div></div></div><div className="text-right text-xs text-ink-soft"><div className="capitalize">{m.role}</div><div>seen {timeAgo(m.lastSeenAt)}</div></div></li>)}</ul>
          {members.length > 1 && <button className="btn-ghost mt-3 text-tomato-600" disabled={busy === "leave"} onClick={() => { if (confirm("Leave this household? You'll get a fresh empty one.")) run("leave", async () => { await api("/api/household/leave", { method: "POST" }); router.refresh(); }); }}><LogOut className="h-4 w-4" />Leave household</button>}
        </Card>
        <Card>
          <h2 className="font-bold">Invite someone</h2>
          <p className="mt-1 text-sm text-ink-soft">Share the code or link. They&apos;ll join this household on signup, or from this page if they already have an account.</p>
          <div className="mt-3 flex items-center gap-2"><code className="flex-1 rounded-xl bg-paper-2 px-4 py-3 text-center text-2xl font-bold tracking-[0.3em]">{code}</code><button className="btn-secondary" onClick={copy}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied" : "Copy"}</button></div>
          <button className="btn-ghost mt-2 text-xs" disabled={busy === "rotate"} onClick={() => run("rotate", async () => { const r = await api<{ inviteCode: string }>("/api/household/invite", { method: "POST" }); setCode(r.inviteCode); })}><RefreshCw className="h-3.5 w-3.5" />Generate a new code (old one stops working)</button>
          <hr className="my-4 border-line" />
          <h3 className="text-sm font-bold">Have a code? Join another household</h3>
          <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); run("join", async () => { const r = await api<{ household: { name: string } }>("/api/household/join", { method: "POST", json: { code: join.trim() } }); setMsg({ tone: "success", text: `Joined ${r.household.name}` }); setJoin(""); router.refresh(); }); }}><input className="input uppercase" placeholder="ABC123" value={join} onChange={(e) => setJoin(e.target.value.toUpperCase())} maxLength={12} /><button className="btn-secondary" disabled={busy === "join" || join.trim().length < 4}>{busy === "join" ? <Spinner /> : "Join"}</button></form>
          <p className="mt-2 text-xs text-ink-soft">Joining moves you out of your current household.</p>
        </Card>
      </div>
      <Card>
        <h2 className="flex items-center gap-2 font-bold"><Receipt className="h-4 w-4 text-leaf-700" />Past trips</h2>
        {trips.length ? <ul className="mt-3 divide-y divide-line text-sm">{trips.map((t) => <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><div><div className="font-medium">{fmtMoney(t.totalCents)} · {t.itemCount} items{t.storeNames.length ? ` · ${t.storeNames.slice(0, 2).join(" & ")}` : ""}</div><div className="text-xs text-ink-soft">{new Date(t.completedAt).toLocaleDateString()} · saved {fmtMoney(t.savingsCents)}</div></div><Link href={`/share/${t.shareSlug}?mine=1`} className="btn-ghost btn-sm">Share card</Link></li>)}</ul> : <p className="mt-2 text-sm text-ink-soft">No trips yet. Finish a shopping list to log one and get your first Receipt Flex.</p>}
      </Card>
    </div>
  );
}
