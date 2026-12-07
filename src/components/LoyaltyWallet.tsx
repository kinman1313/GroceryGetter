"use client";
import { useMemo, useState } from "react";
import { CreditCard, ExternalLink, Plus, ScanBarcode, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import type { LoyaltyCardView } from "@/lib/services/loyalty";
import { Alert, Card, Spinner } from "./ui";
import { LoyaltyBarcode } from "./LoyaltyBarcode";

type ChainOption = { slug: string; name: string; program: string };

export function LoyaltyWallet({ initialCards, chains, nearbyChainSlugs }: { initialCards: LoyaltyCardView[]; chains: ChainOption[]; nearbyChainSlugs: string[] }) {
  const [cards, setCards] = useState(initialCards);
  const [chainSlug, setChainSlug] = useState("");
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [showing, setShowing] = useState<string | null>(null);

  const nearby = useMemo(() => chains.filter((c) => nearbyChainSlugs.includes(c.slug)), [chains, nearbyChainSlugs]);
  const others = useMemo(() => chains.filter((c) => !nearbyChainSlugs.includes(c.slug)), [chains, nearbyChainSlugs]);
  const replacing = cards.some((c) => c.chainSlug === chainSlug);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy("add"); setMsg(null);
    try {
      const r = await api<{ card: LoyaltyCardView }>("/api/loyalty", { method: "POST", json: { chainSlug, number } });
      setCards((cs) => [...cs.filter((c) => c.chainSlug !== r.card.chainSlug), r.card]);
      setMsg({ tone: "success", text: `${r.card.chainName} card saved` });
      setNumber(""); setChainSlug("");
    } catch (err) { setMsg({ tone: "error", text: err instanceof ApiError ? err.message : "Could not save the card" }); } finally { setBusy(null); }
  }

  async function remove(c: LoyaltyCardView) {
    if (!confirm(`Remove your ${c.chainName} card?`)) return;
    setBusy(c.id); setMsg(null);
    try { await api(`/api/loyalty/${c.id}`, { method: "DELETE" }); setCards((cs) => cs.filter((x) => x.id !== c.id)); } catch (err) { setMsg({ tone: "error", text: err instanceof ApiError ? err.message : "Could not remove the card" }); } finally { setBusy(null); }
  }

  return (
    <Card as="section">
      <h2 className="flex items-center gap-2 font-bold"><CreditCard className="h-4 w-4 text-leaf-700" />Store cards</h2>
      <p className="mt-1 text-sm text-ink-soft">Save your loyalty cards so the barcode is ready at checkout, and see which deals need a card or a clipped coupon. Cards are shared with your household and stored encrypted.</p>
      {msg && <Alert tone={msg.tone} className="mt-3">{msg.text}</Alert>}
      {cards.length > 0 && (
        <ul className="mt-4 divide-y divide-line text-sm">
          {cards.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div><div className="font-medium">{c.chainName}</div><div className="text-xs text-ink-soft">{c.program} · ending {c.last4}</div></div>
              <div className="flex flex-wrap gap-1">
                <button className="btn-secondary btn-sm" onClick={() => setShowing(c.id)}><ScanBarcode className="h-3.5 w-3.5" />Show card</button>
                {c.couponUrl && <a className="btn-ghost btn-sm" href={c.couponUrl} target="_blank" rel="noopener noreferrer">Clip coupons<ExternalLink className="h-3.5 w-3.5" /></a>}
                <button className="btn-ghost btn-sm text-tomato-600" onClick={() => remove(c)} disabled={busy === c.id} aria-label={`Remove ${c.chainName} card`}>{busy === c.id ? <Spinner /> : <Trash2 className="h-3.5 w-3.5" />}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <select className="input" value={chainSlug} onChange={(e) => setChainSlug(e.target.value)} aria-label="Store" required>
          <option value="" disabled>Choose a store…</option>
          {nearby.length > 0 && <optgroup label="Near you">{nearby.map((c) => <option key={c.slug} value={c.slug}>{c.name} · {c.program}</option>)}</optgroup>}
          <optgroup label={nearby.length ? "Other stores" : "Stores"}>{others.map((c) => <option key={c.slug} value={c.slug}>{c.name} · {c.program}</option>)}</optgroup>
        </select>
        <input className="input font-mono" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="Card number or phone" inputMode="text" autoComplete="off" maxLength={60} aria-label="Card number or phone" required />
        <button className="btn-primary" disabled={busy === "add" || !chainSlug || number.trim().length < 4}>{busy === "add" ? <Spinner /> : <Plus className="h-4 w-4" />}{replacing ? "Replace" : "Add card"}</button>
      </form>
      <p className="mt-2 text-xs text-ink-soft">Stores don&apos;t let other apps clip digital coupons for you. Use <b>Clip coupons</b> to open the store&apos;s coupon page, sign in once, and tap the offers your list needs.</p>
      <LoyaltyBarcode cardId={showing} onClose={() => setShowing(null)} />
    </Card>
  );
}
