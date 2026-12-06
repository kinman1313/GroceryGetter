"use client";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import type { PantryItem } from "@/db/schema";
import { api, timeAgo } from "@/lib/client";
import { Alert, Spinner, cn } from "./ui";

export function PantryManager({ initial, quickPicks }: { initial: PantryItem[]; quickPicks: { id: string; name: string }[] }) {
  const [items, setItems] = useState(initial);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const have = new Set(items.map((i) => i.canonicalId).filter(Boolean));
  async function add(l: string, canonicalId?: string) {
    setBusy(canonicalId ?? "add"); setError(null);
    try { const r = await api<{ item: PantryItem }>("/api/pantry", { method: "POST", json: { label: l, canonicalId } }); setItems((xs) => [r.item, ...xs.filter((x) => x.id !== r.item.id)]); setLabel(""); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  }
  async function remove(i: PantryItem) { setItems((xs) => xs.filter((x) => x.id !== i.id)); await api(`/api/pantry/${i.id}`, { method: "DELETE" }).catch(() => setItems((xs) => [i, ...xs])); }
  return (
    <div className="space-y-4">
      <form onSubmit={(e) => { e.preventDefault(); if (label.trim()) add(label.trim()); }} className="flex gap-2"><input className="input" placeholder="Add an item you have: soy sauce, rice, frozen peas…" value={label} onChange={(e) => setLabel(e.target.value)} /><button className="btn-primary" disabled={busy === "add" || !label.trim()}>{busy === "add" ? <Spinner /> : <Plus className="h-4 w-4" />}Add</button></form>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="card p-4"><div className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-soft">Common staples</div><div className="flex flex-wrap gap-1.5">{quickPicks.map((q) => <button key={q.id} disabled={have.has(q.id) || busy === q.id} onClick={() => add(q.name, q.id)} className={cn("chip", have.has(q.id) && "chip-on opacity-60")}>{have.has(q.id) ? "✓ " : "+ "}{q.name}</button>)}</div></div>
      {items.length ? (
        <ul className="card divide-y divide-line">{items.map((i) => <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"><div><div className="font-medium">{i.label}</div><div className="text-xs text-ink-soft">added {timeAgo(i.updatedAt)}</div></div><button className="btn-ghost p-1.5 text-ink-soft" onClick={() => remove(i)} aria-label="Remove"><X className="h-4 w-4" /></button></li>)}</ul>
      ) : <div className="text-center text-sm text-ink-soft">Your pantry is empty. Tap staples above or add anything.</div>}
    </div>
  );
}
