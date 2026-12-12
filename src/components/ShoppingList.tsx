"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Trash2, ShoppingCart, ExternalLink, Share2, Users, RotateCcw, Package, ScanBarcode, Scissors, CreditCard } from "lucide-react";
import Link from "next/link";
import type { StoreCardHint } from "@/lib/services/loyalty";
import { LoyaltyBarcode } from "./LoyaltyBarcode";
import { ReceiptScanner } from "./ReceiptScanner";
import type { ShoppingList as List, ShoppingListItem } from "@/db/schema";
import { api, ApiError, fmtMoney, timeAgo } from "@/lib/client";
import { SPONSORSHIP_POLICY } from "@/lib/legal";
import { Alert, Empty, Modal, Spinner, cn } from "./ui";
import { AISLE_ORDER } from "@/data/catalog";

type Resp = { list: List; items: ShoppingListItem[]; version: number; me: string; stores?: StoreCardHint[] } | { unchanged: true; version: number };
type Handoff = { provider: string; url: string; items: number; estimatedBasketCents: number; note: string; mode: "api" | "link"; attributed?: boolean };

export function ShoppingList({ me, householdName, kroger, krogerFlash, instacartConfigured }: { me: string; householdName: string; kroger: "off" | "available" | "connected"; krogerFlash: string | null; instacartConfigured: boolean }) {
  const router = useRouter();
  const [list, setList] = useState<List | null>(null);
  const [items, setItems] = useState<ShoppingListItem[]>([]);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [newItem, setNewItem] = useState("");
  const [adding, setAdding] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [handoff, setHandoff] = useState<Handoff | { provider: "kroger"; added: string[]; missed: string[]; cartUrl: string } | null>(null);
  const [cartBusy, setCartBusy] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [actual, setActual] = useState("");
  const [finishing, setFinishing] = useState(false);
  const [hideChecked, setHideChecked] = useState(false);
  const [synced, setSynced] = useState<number | null>(null);
  const versionRef = useRef(0);
  const [hints, setHints] = useState<StoreCardHint[]>([]);
  const [showCard, setShowCard] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<Resp>(`/api/list?since=${versionRef.current}`);
      if ("unchanged" in r) return;
      versionRef.current = r.version; setVersion(r.version); setList(r.list); setItems(r.items); setHints(r.stores ?? []); setSynced(Date.now()); setError(null);
    } catch (e) { setError(e instanceof ApiError ? e.message : "Lost connection"); }
  }, []);
  useEffect(() => { load(); const t = setInterval(() => { if (document.visibilityState === "visible") load(); }, 4000); const onVis = () => load(); document.addEventListener("visibilitychange", onVis); return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); }; }, [load]);

  async function toggle(item: ShoppingListItem) {
    const next = !item.checked;
    setItems((xs) => xs.map((x) => (x.id === item.id ? { ...x, checked: next, checkedBy: next ? me : null, cartStatus: null } : x)));
    try { await api(`/api/list/items/${item.id}`, { method: "PATCH", json: { checked: next } }); versionRef.current = 0; await load(); } catch { setItems((xs) => xs.map((x) => (x.id === item.id ? item : x))); }
  }
  async function remove(item: ShoppingListItem) { setItems((xs) => xs.filter((x) => x.id !== item.id)); try { await api(`/api/list/items/${item.id}`, { method: "DELETE" }); versionRef.current = 0; await load(); } catch { await load(); } }
  async function add(e: React.FormEvent) { e.preventDefault(); if (!newItem.trim()) return; setAdding(true); try { await api("/api/list/items", { method: "POST", json: { label: newItem.trim() } }); setNewItem(""); versionRef.current = 0; await load(); } catch (err) { setError((err as Error).message); } finally { setAdding(false); } }
  async function uncheckAll() { if (!list) return; await api("/api/list/clear", { method: "POST", json: { listId: list.id } }); versionRef.current = 0; await load(); }
  async function cart(provider: "instacart" | "walmart" | "kroger") {
    if (!list) return; setCartBusy(provider); setHandoff(null);
    try { const r = await api<Handoff>(`/api/cart/${provider}`, { method: "POST", json: { listId: list.id, retailerSlug: null } }); setHandoff(r); if ("url" in r && r.url) window.open(r.url, "_blank", "noopener"); } catch (e) { setError(e instanceof ApiError ? e.message : "Cart handoff failed"); } finally { setCartBusy(null); }
  }
  async function finish() {
    if (!list) return; setFinishing(true);
    try { const cents = actual ? Math.round(parseFloat(actual) * 100) : null; const r = await api<{ shareUrl: string }>("/api/list/complete", { method: "POST", json: { listId: list.id, actualTotalCents: Number.isFinite(cents) ? cents : null } }); router.push(r.shareUrl + "?mine=1"); } catch (e) { setError(e instanceof ApiError ? e.message : "Could not complete"); setFinishing(false); }
  }

  const groups = useMemo(() => {
    const byStore = new Map<string, Map<string, ShoppingListItem[]>>();
    for (const i of items) { if (hideChecked && i.checked) continue; const store = i.storeName ?? "Any store"; if (!byStore.has(store)) byStore.set(store, new Map()); const aisles = byStore.get(store)!; if (!aisles.has(i.aisle)) aisles.set(i.aisle, []); aisles.get(i.aisle)!.push(i); }
    const storeOrder = (s: string) => (s === "Pantry" ? 2 : s === "Any store" ? 1 : 0);
    return [...byStore.entries()].sort((a, b) => storeOrder(a[0]) - storeOrder(b[0]) || a[0].localeCompare(b[0])).map(([store, aisles]) => ({ store, aisles: [...aisles.entries()].sort((a, b) => AISLE_ORDER.indexOf(a[0]) - AISLE_ORDER.indexOf(b[0])) }));
  }, [items, hideChecked]);
  const shop = items.filter((i) => i.storeName !== "Pantry");
  const open = shop.filter((i) => !i.checked);
  const est = open.reduce((s, i) => s + i.estPriceCents, 0);
  const total = shop.reduce((s, i) => s + i.estPriceCents, 0);
  const retail = shop.reduce((s, i) => s + i.retailPriceCents, 0);

  if (!list) return error ? <Alert tone="error">{error}</Alert> : <div className="flex justify-center py-20"><Spinner className="h-6 w-6" /></div>;
  return (
    <div className="space-y-4">
      {krogerFlash === "connected" && <Alert tone="success">Kroger connected. You can now send the list straight to your Kroger cart.</Alert>}
      {krogerFlash === "error" && <Alert tone="error">Kroger sign-in didn&apos;t complete. Try again.</Alert>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-2xl font-bold">{list.name}</h1><p className="text-sm text-ink-soft"><Users className="mr-1 inline h-3.5 w-3.5" />{householdName} · {open.length} of {shop.length} left · live, synced {synced ? timeAgo(synced) : "…"}</p></div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary" onClick={() => setCartOpen(true)} disabled={!open.length}><ShoppingCart className="h-4 w-4" />Send to cart</button>
          <button className="btn-secondary" onClick={() => setDoneOpen(true)} disabled={!shop.length}><Check className="h-4 w-4" />Finish trip</button>
          <ReceiptScanner variant="primary" label="Scan receipt" />
        </div>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
        <div className="flex gap-6"><div><div className="text-xs text-ink-soft">Still to buy</div><div className="text-xl font-bold tabular-nums">{fmtMoney(est)}</div></div><div><div className="text-xs text-ink-soft">Whole list</div><div className="text-xl font-bold tabular-nums">{fmtMoney(total)}</div></div>{retail > total && <div><div className="text-xs text-ink-soft">vs regular price</div><div className="text-xl font-bold tabular-nums text-leaf-700">−{fmtMoney(retail - total)}</div></div>}</div>
        <div className="flex items-center gap-3 text-xs"><label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-leaf-600" checked={hideChecked} onChange={(e) => setHideChecked(e.target.checked)} />Hide checked</label><button className="btn-ghost btn-sm" onClick={uncheckAll} disabled={!items.some((i) => i.checked)}><RotateCcw className="h-3.5 w-3.5" />Uncheck all</button></div>
      </div>
      <form onSubmit={add} className="flex gap-2"><input className="input" placeholder="Add anything: tortillas, dish soap, 2 lb carrots…" value={newItem} onChange={(e) => setNewItem(e.target.value)} /><button className="btn-primary" disabled={adding || !newItem.trim()}>{adding ? <Spinner /> : <Plus className="h-4 w-4" />}Add</button></form>
      {items.length === 0 ? <Empty title="Nothing on the list yet" body="Add deals from the Deals page, generate a meal plan, or type an item above. Everyone in your household sees changes within seconds." /> : groups.map((g) => (
        <section key={g.store} className="card overflow-hidden">
          <header className="flex items-center justify-between bg-paper-2/70 px-4 py-2.5 text-sm font-bold">{g.store === "Pantry" ? <span className="inline-flex items-center gap-1.5"><Package className="h-4 w-4" />Already in your pantry</span> : g.store}<span className="text-xs font-normal text-ink-soft">{[...g.aisles.values()].flatMap(([, x]) => x).filter((i) => !i.checked).length} left</span></header>
          <StorePrep hint={hints.find((h) => h.storeName === g.store)} onShowCard={setShowCard} />
          {g.aisles.map(([aisle, rows]) => (
            <div key={aisle}>
              <div className="px-4 pt-3 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{aisle}</div>
              <ul>{rows.map((i) => (
                <li key={i.id} className={cn("group flex items-start gap-3 px-4 py-2.5", i.checked && "opacity-55")}>
                  <button onClick={() => toggle(i)} aria-label={i.checked ? "Uncheck" : "Check"} className={cn("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg border-2 transition", i.checked ? "border-leaf-600 bg-leaf-600 text-on-accent" : "border-line bg-surface hover:border-leaf-500")}>{i.checked && <Check className="h-4 w-4" />}</button>
                  <div className="min-w-0 flex-1">
                    <div className={cn("text-sm font-medium", i.checked && "line-through")}>{i.qty !== 1 && <span className="mr-1 tabular-nums text-ink-soft">{i.qty}×</span>}{i.label}{i.unitLabel && <span className="ml-1 text-xs text-ink-soft">({i.unitLabel})</span>}</div>
                    {i.detail && <div className="text-xs text-ink-soft">{i.detail}{i.checked && i.checkedBy && i.checkedBy !== me ? " · checked by a housemate" : ""}</div>}
                    {i.cartStatus === "kroger" && <div className="mt-0.5 text-xs font-medium text-leaf-700">In your Kroger cart</div>}
                    {i.cartStatus === "kroger_missing" && !i.checked && <div className="mt-0.5 text-xs font-medium text-citrus-600">Not found at Kroger, still to buy</div>}
                  </div>
                  <div className="text-right text-sm tabular-nums">{i.storeName !== "Pantry" && <div>{fmtMoney(i.estPriceCents)}</div>}{i.retailPriceCents > i.estPriceCents && <div className="text-[11px] text-ink-soft line-through">{fmtMoney(i.retailPriceCents)}</div>}</div>
                  <button onClick={() => remove(i)} className="btn-ghost -mr-2 p-1.5 text-ink-soft opacity-0 transition group-hover:opacity-100 focus:opacity-100" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                </li>))}</ul>
            </div>
          ))}
        </section>
      ))}
      <div className="text-center text-[11px] text-ink-soft">List v{version} · estimates come from this week&apos;s ads; in-store prices can differ.</div>

      <Modal open={cartOpen} onClose={() => { setCartOpen(false); setHandoff(null); }} title="Send your list to a cart">
        <p className="text-sm text-ink-soft">{open.length} open items · about {fmtMoney(est)} by our estimate from store ads (not a quote from any retailer). {SPONSORSHIP_POLICY.listCommission}</p>
        <div className="mt-4 space-y-2">
          {instacartConfigured
            ? <div className="rounded-xl border border-line p-3"><InstacartCta busy={cartBusy === "instacart"} onClick={() => cart("instacart")} /><p className="mt-2 text-center text-xs text-ink-soft">Sends your list to Instacart as a shopping list. Nothing is added to a cart or bought until you pick a store and check out there; prices and fees are Instacart&apos;s and will differ from our estimates.</p></div>
            : <CartBtn busy={cartBusy === "instacart"} onClick={() => cart("instacart")} title="Instacart (search links)" body="Opens Instacart searches for your items. Nothing is added to a cart; you add each item yourself, at Instacart&apos;s prices." />}
          <CartBtn busy={cartBusy === "walmart"} onClick={() => cart("walmart")} title="Walmart (search links)" body="Opens a Walmart search. Nothing is added to a cart; you add each item yourself, at Walmart&apos;s prices." />
          {kroger === "connected" && <CartBtn busy={cartBusy === "kroger"} onClick={() => cart("kroger")} title="Kroger family stores (adds to your cart)" body="Adds the items Kroger finds to your Kroger cart, then shows which were added and which were not. Check your cart before you check out; Kroger&apos;s prices apply." />}
          {kroger === "available" && <a href="/api/integrations/kroger/connect" className="flex w-full items-center justify-between rounded-xl border border-line p-3 text-left hover:bg-paper-2"><span><span className="block font-semibold">Connect Kroger</span><span className="text-xs text-ink-soft">Sign in once; after that we add the items Kroger finds to your Kroger cart and tell you which it could not find</span></span><ExternalLink className="h-4 w-4 text-ink-soft" /></a>}
        </div>
        {handoff && <p className="mt-3 text-xs text-ink-soft">When the order arrives, upload its e-receipt with Scan receipt to log what you really paid and saved.</p>}
        {handoff && ("added" in handoff ? <Alert tone="success" className="mt-4">Added {handoff.added.length} {handoff.added.length === 1 ? "item" : "items"} to your Kroger cart and checked {handoff.added.length === 1 ? "it" : "them"} off.{handoff.missed.length ? ` Kroger didn't have ${handoff.missed.length}: ${handoff.missed.join(", ")}. Those stay on your list, marked "Not found at Kroger".` : ""} <a className="underline" href={handoff.cartUrl} target="_blank" rel="noopener">Open cart</a></Alert> : <Alert tone="info" className="mt-4">{handoff.note} <a className="underline" href={handoff.url} target="_blank" rel="noopener">Open again</a></Alert>)}
      </Modal>

      <Modal open={doneOpen} onClose={() => setDoneOpen(false)} title="Finish this trip">
        <div className="rounded-xl border border-leaf-500/40 bg-leaf-50 p-4 text-sm text-leaf-900">
          <div className="font-semibold">Fastest: snap the receipt</div>
          <p className="mt-1 text-xs">We check off what you bought, use what you really paid, and count only savings the store backs up.</p>
          <ReceiptScanner variant="primary" label="Scan receipt" className="mt-3" />
        </div>
        <p className="mt-4 text-sm text-ink-soft">Or finish by hand: we&apos;ll save the trip, remember staples you bought so they don&apos;t get re-added, and make your Receipt Flex card.</p>
        <div className="mt-4 rounded-xl bg-paper-2 p-4 text-sm"><div className="flex justify-between"><span>Items checked off</span><b>{shop.filter((i) => i.checked).length} / {shop.length}</b></div><div className="flex justify-between"><span>Estimated total</span><b>{fmtMoney(shop.filter((i) => i.checked).length ? shop.filter((i) => i.checked).reduce((s, i) => s + i.estPriceCents, 0) : total)}</b></div></div>
        <label className="label mt-4">What did the receipt actually say? (optional)</label>
        <div className="flex items-center gap-2"><span className="text-lg font-bold">$</span><input className="input" inputMode="decimal" placeholder="71.58" value={actual} onChange={(e) => setActual(e.target.value)} /></div>
        <button className="btn-primary mt-5 w-full" onClick={finish} disabled={finishing}>{finishing ? <Spinner /> : <Share2 className="h-4 w-4" />}Complete trip and get my share card</button>
      </Modal>
      <LoyaltyBarcode cardId={showCard} onClose={() => setShowCard(null)} />
    </div>
  );
}

function CartBtn({ title, body, busy, onClick }: { title: string; body: string; busy: boolean; onClick: () => void }) {
  return <button onClick={onClick} disabled={busy} className="flex w-full items-center justify-between rounded-xl border border-line p-3 text-left hover:bg-paper-2 disabled:opacity-60"><span><span className="block font-semibold">{title}</span><span className="text-xs text-ink-soft">{body}</span></span>{busy ? <Spinner /> : <ExternalLink className="h-4 w-4 text-ink-soft" />}</button>;
}

/** Checkout prep under each store heading: the card to show and the coupons to clip before you go. */
function StorePrep({ hint, onShowCard }: { hint: StoreCardHint | undefined; onShowCard: (id: string) => void }) {
  if (!hint || (!hint.program && !hint.needsCoupon.length)) return null;
  const { card, needsCard, needsCoupon } = hint;
  if (!card && !needsCard.length && !needsCoupon.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-leaf-50/50 px-4 py-2 text-xs">
      {card ? (
        <button className="btn-secondary btn-sm" onClick={() => onShowCard(card.id)}><ScanBarcode className="h-3.5 w-3.5" />Show {hint.program ?? "card"} ··{card.last4}</button>
      ) : hint.program && (
        <Link href="/app/settings#store-cards" className="btn-ghost btn-sm"><CreditCard className="h-3.5 w-3.5" />Add your {hint.program}</Link>
      )}
      {needsCard.length > 0 && <span className="text-ink-soft" title={needsCard.join(", ")}>{needsCard.length} sale price{needsCard.length > 1 ? "s" : ""} need{needsCard.length > 1 ? "" : "s"} the card</span>}
      {needsCoupon.length > 0 && (
        hint.couponUrl
          ? <a className="btn-ghost btn-sm text-citrus-600" href={hint.couponUrl} target="_blank" rel="noopener noreferrer" title={needsCoupon.join(", ")}><Scissors className="h-3.5 w-3.5" />Clip {needsCoupon.length} digital coupon{needsCoupon.length > 1 ? "s" : ""}<ExternalLink className="h-3 w-3" /></a>
          : <span className="inline-flex items-center gap-1 text-citrus-600" title={needsCoupon.join(", ")}><Scissors className="h-3.5 w-3.5" />Clip {needsCoupon.length} digital coupon{needsCoupon.length > 1 ? "s" : ""} in the {hint.chainName} app</span>
      )}
    </div>
  );
}

/**
 * Instacart Developer Platform CTA. Instacart's review requires the approved label ("Shop on Instacart"), the dark,
 * light or white theme, a 46px tall pill with a 29.5px radius and the full-color 22px logo. The logo file comes
 * from the Instacart Developer Dashboard (Design > Instacart logos) and goes in public/brand/instacart-logo.svg;
 * until it is there the image hides itself. Check the theme colors against the dashboard before the review demo.
 */
function InstacartCta({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className="mx-auto flex items-center justify-center gap-2 px-[18px] font-semibold text-white disabled:opacity-60" style={{ height: 46, borderRadius: 29.5, background: "#003D29", minWidth: 220 }}>
      {busy ? <Spinner /> : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/brand/instacart-logo.svg" alt="" width={22} height={22} style={{ width: 22, height: 22 }} onError={(e) => { e.currentTarget.style.display = "none"; }} />
      )}
      <span>Shop on Instacart</span>
    </button>
  );
}
