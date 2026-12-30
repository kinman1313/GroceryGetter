"use client";
import { detailHasWalmartPrice } from "@/lib/walmart-copy";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCheck,
  Plus,
  Trash2,
  ShoppingCart,
  ExternalLink,
  Share2,
  Users,
  RotateCcw,
  Package,
  ScanBarcode,
  Scissors,
  CreditCard,
  Store,
  Sun,
  WifiOff,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import type { StoreCardHint } from "@/lib/services/loyalty";
import { LoyaltyBarcode } from "./LoyaltyBarcode";
import { ReceiptScanner } from "./ReceiptScanner";
import type { ShoppingList as List, ShoppingListItem } from "@/db/schema";
import { api, ApiError, fmtMoney, timeAgo } from "@/lib/client";
import { hapticTick } from "@/lib/haptics";
import { SPONSORSHIP_POLICY } from "@/lib/legal";
import { Alert, Empty, Modal, Spinner, Stamp, cn } from "./ui";
import { AISLE_ORDER } from "@/data/catalog";

type Resp = { list: List; items: ShoppingListItem[]; version: number; me: string; stores?: StoreCardHint[] } | { unchanged: true; version: number };
type Handoff = { provider: string; url: string; items: number; estimatedBasketCents: number; note: string; mode: "api" | "link"; attributed?: boolean };

type WakeLockSentinelLike = {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: "release", listener: () => void) => void;
};
type NavigatorWithWakeLock = Navigator & {
  wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
};

type CachedList = {
  list: List;
  items: ShoppingListItem[];
  version: number;
  hints: StoreCardHint[];
  savedAt: number;
};
type PendingQueue = Record<string, { listId: string; checked: boolean }>;

const CACHE_KEY = "gg-aisle-list-cache-v1";
const QUEUE_KEY = "gg-aisle-toggle-queue-v1";

function readCache(): CachedList | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as CachedList) : null;
  } catch {
    return null;
  }
}

function writeCache(data: Omit<CachedList, "savedAt">) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...data, savedAt: Date.now() }));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function readQueue(): PendingQueue {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as PendingQueue) : {};
  } catch {
    return {};
  }
}

function writeQueue(q: PendingQueue) {
  try {
    if (Object.keys(q).length === 0) localStorage.removeItem(QUEUE_KEY);
    else localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  } catch {
    // Ignore storage errors.
  }
}

function applyQueue(rows: ShoppingListItem[], listId: string, queue: PendingQueue, me: string): ShoppingListItem[] {
  const keys = Object.keys(queue);
  if (!keys.length) return rows;
  return rows.map((item) => {
    const entry = queue[item.id];
    if (!entry || entry.listId !== listId) return item;
    return { ...item, checked: entry.checked, checkedBy: entry.checked ? me : null, cartStatus: null };
  });
}

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

const noopSubscribe = () => () => {};

function isConnectivityError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (err instanceof ApiError) return err.status >= 500 || err.status === 0;
  return true;
}

export function ShoppingList({
  me,
  householdName,
  kroger,
  krogerFlash,
  instacartConfigured,
}: {
  me: string;
  householdName: string;
  kroger: "off" | "available" | "connected";
  krogerFlash: string | null;
  instacartConfigured: boolean;
}) {
  const router = useRouter();
  const [list, setList] = useState<List | null>(null);
  const [items, setItems] = useState<ShoppingListItem[]>([]);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [newItem, setNewItem] = useState("");
  const [adding, setAdding] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [handoff, setHandoff] = useState<Handoff | { provider: "kroger"; added: string[]; missed: string[]; cartUrl: string } | null>(null);
  const [cartBusy, setCartBusy] = useState<string | null>(null);
  const [doneOpen, setDoneOpen] = useState(false);
  const [actual, setActual] = useState("");
  const [finishing, setFinishing] = useState(false);
  const [hideChecked, setHideChecked] = useState(false);
  const [synced, setSynced] = useState<number | null>(null);
  const [hints, setHints] = useState<StoreCardHint[]>([]);
  const [showCard, setShowCard] = useState<string | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [wakeWanted, setWakeWanted] = useState(false);
  const [wakeActive, setWakeActive] = useState(false);

  const versionRef = useRef(0);
  const listRef = useRef<List | null>(null);
  const flushingRef = useRef(false);
  const wakeSentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const isOnline = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const wakeSupported = useSyncExternalStore(
    noopSubscribe,
    () => typeof navigator !== "undefined" && "wakeLock" in navigator,
    () => false,
  );

  // Screen Wake Lock: keeps the list lit while pushing a cart; auto-reacquires on tab return.
  useEffect(() => {
    if (!wakeWanted || !wakeSupported) {
      const sentinel = wakeSentinelRef.current;
      wakeSentinelRef.current = null;
      sentinel?.release().catch(() => {});
      return;
    }

    let cancelled = false;
    const acquire = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      const wl = (navigator as NavigatorWithWakeLock).wakeLock;
      if (!wl) return;
      try {
        const sentinel = await wl.request("screen");
        if (cancelled) {
          sentinel.release().catch(() => {});
          return;
        }
        wakeSentinelRef.current = sentinel;
        setWakeActive(true);
        sentinel.addEventListener?.("release", () => {
          if (wakeSentinelRef.current === sentinel) {
            wakeSentinelRef.current = null;
            setWakeActive(false);
          }
        });
      } catch {
        if (!cancelled) setWakeActive(false);
      }
    };

    void acquire();
    const onVis = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
      const sentinel = wakeSentinelRef.current;
      wakeSentinelRef.current = null;
      sentinel?.release().catch(() => {});
    };
  }, [wakeWanted, wakeSupported]);

  const flushQueue = useCallback(async (): Promise<boolean> => {
    if (flushingRef.current) return false;
    const queue = readQueue();
    const entries = Object.entries(queue);
    if (!entries.length || (typeof navigator !== "undefined" && !navigator.onLine)) return false;

    flushingRef.current = true;
    let flushedAny = false;
    const nextQueue: PendingQueue = { ...queue };
    try {
      for (const [itemId, entry] of entries) {
        try {
          await api(`/api/list/items/${itemId}`, { method: "PATCH", json: { checked: entry.checked } });
          delete nextQueue[itemId];
          flushedAny = true;
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) {
            delete nextQueue[itemId];
            flushedAny = true;
          } else {
            break;
          }
        }
      }
      writeQueue(nextQueue);
      setPendingCount(Object.keys(nextQueue).length);
    } finally {
      flushingRef.current = false;
    }
    return flushedAny;
  }, []);

  const load = useCallback(async () => {
    try {
      const flushed = await flushQueue();
      if (flushed) versionRef.current = 0;

      const r = await api<Resp>(`/api/list?since=${versionRef.current}`);
      setOfflineMode(false);
      setError(null);
      if ("unchanged" in r) return;

      const queue = readQueue();
      const mergedItems = applyQueue(r.items, r.list.id, queue, me);
      versionRef.current = r.version;
      listRef.current = r.list;
      setVersion(r.version);
      setList(r.list);
      setItems(mergedItems);
      setHints(r.stores ?? []);
      setSynced(Date.now());
      setPendingCount(Object.keys(queue).length);
      writeCache({ list: r.list, items: mergedItems, version: r.version, hints: r.stores ?? [] });
    } catch (e) {
      if (isConnectivityError(e)) {
        setOfflineMode(true);
        const queue = readQueue();
        setPendingCount(Object.keys(queue).length);
        if (!listRef.current) {
          const cached = readCache();
          if (cached) {
            const merged = applyQueue(cached.items, cached.list.id, queue, me);
            listRef.current = cached.list;
            versionRef.current = cached.version;
            setList(cached.list);
            setItems(merged);
            setHints(cached.hints);
            setVersion(cached.version);
            setSynced(cached.savedAt);
            setError(null);
            return;
          }
        } else {
          setError(null);
          return;
        }
      }
      setError(e instanceof ApiError ? e.message : "Lost connection");
    }
  }, [flushQueue, me]);

  useEffect(() => {
    const init = setTimeout(() => {
      void load();
    }, 0);
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 4000);
    const onVis = () => {
      if (document.visibilityState === "visible") void load();
    };
    const onOnline = () => {
      versionRef.current = 0;
      void load();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    return () => {
      clearTimeout(init);
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
    };
  }, [load]);

  const queueChanges = useCallback((updates: { id: string; checked: boolean }[], listId: string) => {
    const q = readQueue();
    for (const u of updates) {
      q[u.id] = { listId, checked: u.checked };
    }
    writeQueue(q);
    setPendingCount(Object.keys(q).length);
  }, []);

  async function toggle(item: ShoppingListItem) {
    const next = !item.checked;
    const aislePeers = items.filter((x) => (x.storeName ?? "Any store") === (item.storeName ?? "Any store") && x.aisle === item.aisle);
    const clearsAisle = next && aislePeers.length > 0 && aislePeers.every((x) => (x.id === item.id ? true : x.checked));
    hapticTick(clearsAisle ? [12, 35, 16] : 10);

    const updatedItems = items.map((x) => (x.id === item.id ? { ...x, checked: next, checkedBy: next ? me : null, cartStatus: null } : x));
    setItems(updatedItems);
    if (list) writeCache({ list, items: updatedItems, version, hints });

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      if (list) queueChanges([{ id: item.id, checked: next }], list.id);
      setOfflineMode(true);
      return;
    }

    try {
      await api(`/api/list/items/${item.id}`, { method: "PATCH", json: { checked: next } });
      const q = readQueue();
      if (item.id in q) {
        delete q[item.id];
        writeQueue(q);
        setPendingCount(Object.keys(q).length);
      }
      versionRef.current = 0;
      await load();
    } catch (err) {
      if (isConnectivityError(err) && list) {
        queueChanges([{ id: item.id, checked: next }], list.id);
        setOfflineMode(true);
      } else {
        setItems((xs) => xs.map((x) => (x.id === item.id ? item : x)));
      }
    }
  }

  async function remove(item: ShoppingListItem) {
    setItems((xs) => xs.filter((x) => x.id !== item.id));
    try {
      await api(`/api/list/items/${item.id}`, { method: "DELETE" });
      versionRef.current = 0;
      await load();
    } catch {
      await load();
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!newItem.trim()) return;
    setAdding(true);
    try {
      await api("/api/list/items", { method: "POST", json: { label: newItem.trim() } });
      setNewItem("");
      versionRef.current = 0;
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAdding(false);
    }
  }

  async function selectAll() {
    if (!list || bulkBusy) return;
    setBulkBusy(true);
    hapticTick([12, 35, 16]);
    const targets = items.filter((x) => x.storeName !== "Pantry" && !x.checked);
    const updated = items.map((x) => (x.storeName === "Pantry" ? x : { ...x, checked: true, checkedBy: me, cartStatus: null }));
    setItems(updated);
    writeCache({ list, items: updated, version, hints });

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      queueChanges(targets.map((x) => ({ id: x.id, checked: true })), list.id);
      setOfflineMode(true);
      setBulkBusy(false);
      return;
    }

    try {
      await api("/api/list/check-all", { method: "POST", json: { listId: list.id, checked: true } });
      writeQueue({});
      setPendingCount(0);
      versionRef.current = 0;
      await load();
    } catch (e) {
      if (isConnectivityError(e)) {
        queueChanges(targets.map((x) => ({ id: x.id, checked: true })), list.id);
        setOfflineMode(true);
      } else {
        setError(e instanceof ApiError ? e.message : "Could not check all items");
        await load();
      }
    } finally {
      setBulkBusy(false);
    }
  }

  async function uncheckAll() {
    if (!list || bulkBusy) return;
    setBulkBusy(true);
    hapticTick(8);
    const targets = items.filter((x) => x.checked);
    const updated = items.map((x) => ({ ...x, checked: false, checkedBy: null, cartStatus: null }));
    setItems(updated);
    writeCache({ list, items: updated, version, hints });

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      queueChanges(targets.map((x) => ({ id: x.id, checked: false })), list.id);
      setOfflineMode(true);
      setBulkBusy(false);
      return;
    }

    try {
      await api("/api/list/clear", { method: "POST", json: { listId: list.id } });
      writeQueue({});
      setPendingCount(0);
      versionRef.current = 0;
      await load();
    } catch (e) {
      if (isConnectivityError(e)) {
        queueChanges(targets.map((x) => ({ id: x.id, checked: false })), list.id);
        setOfflineMode(true);
      } else {
        setError(e instanceof ApiError ? e.message : "Could not uncheck items");
        await load();
      }
    } finally {
      setBulkBusy(false);
    }
  }

  async function cart(provider: "instacart" | "walmart" | "kroger") {
    if (!list) return;
    setCartBusy(provider);
    setHandoff(null);
    try {
      const r = await api<Handoff>(`/api/cart/${provider}`, { method: "POST", json: { listId: list.id, retailerSlug: null } });
      setHandoff(r);
      if ("url" in r && r.url) window.open(r.url, "_blank", "noopener");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Cart handoff failed");
    } finally {
      setCartBusy(null);
    }
  }

  async function finish() {
    if (!list) return;
    setFinishing(true);
    try {
      const cents = actual ? Math.round(parseFloat(actual) * 100) : null;
      const r = await api<{ shareUrl: string }>("/api/list/complete", {
        method: "POST",
        json: { listId: list.id, actualTotalCents: Number.isFinite(cents) ? cents : null },
      });
      router.push(r.shareUrl + "?mine=1");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not complete");
      setFinishing(false);
    }
  }

  const groups = useMemo(() => {
    const byStore = new Map<string, { allCount: number; checkedCount: number; aisles: Map<string, ShoppingListItem[]> }>();
    for (const i of items) {
      const store = i.storeName ?? "Any store";
      let entry = byStore.get(store);
      if (!entry) {
        entry = { allCount: 0, checkedCount: 0, aisles: new Map() };
        byStore.set(store, entry);
      }
      entry.allCount += 1;
      if (i.checked) entry.checkedCount += 1;
      if (hideChecked && i.checked) continue;
      if (!entry.aisles.has(i.aisle)) entry.aisles.set(i.aisle, []);
      entry.aisles.get(i.aisle)!.push(i);
    }
    const storeOrder = (s: string) => (s === "Pantry" ? 2 : s === "Any store" ? 1 : 0);
    return [...byStore.entries()]
      .filter(([, entry]) => entry.aisles.size > 0)
      .sort((a, b) => storeOrder(a[0]) - storeOrder(b[0]) || a[0].localeCompare(b[0]))
      .map(([store, entry]) => ({
        store,
        allCount: entry.allCount,
        checkedCount: entry.checkedCount,
        aisles: [...entry.aisles.entries()].sort((a, b) => AISLE_ORDER.indexOf(a[0]) - AISLE_ORDER.indexOf(b[0])),
      }));
  }, [items, hideChecked]);

  const shop = items.filter((i) => i.storeName !== "Pantry");
  // Lines priced from Walmart's own product prices say so in their detail (see buildShoppingList).
  const hasWalmart = shop.some((i) => detailHasWalmartPrice(i.detail));
  const open = shop.filter((i) => !i.checked);
  const est = open.reduce((s, i) => s + i.estPriceCents, 0);
  const total = shop.reduce((s, i) => s + i.estPriceCents, 0);
  const retail = shop.reduce((s, i) => s + i.retailPriceCents, 0);
  const showOffline = offlineMode || !isOnline;

  if (!list) return error ? <Alert tone="error">{error}</Alert> : <div className="flex justify-center py-20"><Spinner className="h-6 w-6 text-leaf-600" /></div>;

  return (
    <div className="space-y-5">
      {krogerFlash === "connected" && <Alert tone="success">Kroger connected. You can now send the list straight to your Kroger cart.</Alert>}
      {krogerFlash === "error" && <Alert tone="error">Kroger sign-in didn&apos;t complete. Try again.</Alert>}

      {/* Aisle Mode Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-dashed border-line pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-citrus-600">
              Aisle-by-Aisle Ledger
            </span>
            {showOffline ? (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-citrus-600/40 bg-citrus-100 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-citrus-600"
                title="Check-offs are saved on this device and sync automatically when signal returns."
              >
                <WifiOff className="h-3 w-3" aria-hidden />
                Offline · {pendingCount > 0 ? `${pendingCount} queued to sync` : "cached list"}
              </span>
            ) : pendingCount > 0 ? (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-citrus-600/40 bg-citrus-100 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-citrus-600"
              >
                <RefreshCw className="h-3 w-3 animate-spin" aria-hidden />
                Syncing {pendingCount}…
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-leaf-600/30 bg-leaf-50 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-leaf-700">
                <span className="h-1.5 w-1.5 rounded-full bg-leaf-600" aria-hidden />
                Live · synced {synced ? timeAgo(synced) : "…"}
              </span>
            )}
            {wakeSupported && (
              <button
                type="button"
                aria-pressed={wakeWanted}
                onClick={() => {
                  hapticTick(8);
                  const next = !wakeWanted;
                  setWakeWanted(next);
                  if (!next) setWakeActive(false);
                }}
                title="Keep your phone screen lit while shopping in the aisles"
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase transition",
                  wakeWanted
                    ? "border-citrus-600/50 bg-citrus-100 text-ink shadow-xs"
                    : "border-line-strong/70 bg-surface text-ink-soft hover:border-leaf-600 hover:text-ink",
                )}
              >
                <Sun className={cn("h-3 w-3", wakeActive ? "text-citrus-600" : "text-ink-soft")} aria-hidden />
                {wakeWanted ? (wakeActive ? "Screen awake" : "Waking…") : "Keep screen awake"}
              </button>
            )}
          </div>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight">{list.name}</h1>
          <p className="mt-1 font-mono text-xs text-ink-soft">
            <Users className="mr-1 inline h-3.5 w-3.5 text-leaf-700" />
            {householdName} · <b className="text-ink tabular-nums">{open.length}</b> of {shop.length} left
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary" onClick={() => setCartOpen(true)} disabled={!open.length || showOffline}>
            <ShoppingCart className="h-4 w-4" />Send to cart
          </button>
          <button type="button" className="btn-secondary" onClick={() => setDoneOpen(true)} disabled={!shop.length || showOffline}>
            <Check className="h-4 w-4" />Finish trip
          </button>
          <ReceiptScanner variant="primary" label="Scan receipt" />
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {/* Running Register Totals Strip */}
      <div className="card-ledger flex flex-wrap items-center justify-between gap-4 p-4 text-sm">
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">Still to buy</div>
            <div className="mt-0.5 font-mono text-2xl font-extrabold tabular-nums">{fmtMoney(est)}</div>
          </div>
          <div className="border-l border-dashed border-line pl-6">
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">Whole list</div>
            <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums">{fmtMoney(total)}</div>
          </div>
          {retail > total && (
            <div className="border-l border-dashed border-line pl-6">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">vs regular price</div>
              <div className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-leaf-700">−{fmtMoney(retail - total)}</div>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-1.5 font-semibold">
            <input type="checkbox" className="accent-leaf-600" checked={hideChecked} onChange={(e) => setHideChecked(e.target.checked)} />
            Hide checked
          </label>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={selectAll}
            disabled={bulkBusy || open.length === 0}
          >
            <CheckCheck className="h-3.5 w-3.5" />Select all
          </button>
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={uncheckAll}
            disabled={bulkBusy || !items.some((i) => i.checked)}
          >
            <RotateCcw className="h-3.5 w-3.5" />Uncheck all
          </button>
        </div>
      </div>

      {/* Quick-Add Bar */}
      <form onSubmit={add} className="flex gap-2">
        <input
          className="input"
          placeholder={showOffline ? "Reconnect to add new items (check-offs still work offline)" : "Add anything: tortillas, dish soap, 2 lb carrots…"}
          value={newItem}
          disabled={showOffline}
          onChange={(e) => setNewItem(e.target.value)}
        />
        <button type="submit" className="btn-primary shrink-0" disabled={adding || !newItem.trim() || showOffline}>
          {adding ? <Spinner /> : <Plus className="h-4 w-4" />}Add
        </button>
      </form>

      {/* Store & Aisle Ledger Sections */}
      {items.length === 0 ? (
        <Empty
          title="Nothing on the list yet"
          body="Add deals from the Deals page, generate a meal plan, or type an item above. Everyone in your household sees changes within seconds."
        />
      ) : groups.length === 0 ? (
        <div className="ticket-edge flex flex-col items-center gap-2 p-8 text-center">
          <Stamp tone="green" className="stamp-in">All items checked ✓</Stamp>
          <p className="mt-1 text-sm text-ink-soft">Everything on your list is checked off. Ready to scan your receipt or finish the trip.</p>
          <button type="button" className="btn-ghost btn-sm mt-1" onClick={() => setHideChecked(false)}>
            Show checked items
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => {
            const storeLeft = g.allCount - g.checkedCount;
            const storePct = g.allCount ? Math.round((g.checkedCount / g.allCount) * 100) : 0;
            const isPantry = g.store === "Pantry";
            return (
              <section key={g.store} className={cn("card overflow-hidden", isPantry && "border-dashed bg-surface-2/60")}>
                {!isPantry && <div className="wood-trim" aria-hidden />}
                {!isPantry && (
                  <div className="h-[3px] w-full bg-paper-2" aria-hidden>
                    <div className="ribbon-fill h-full" style={{ width: `${storePct}%` }} />
                  </div>
                )}
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line-strong bg-surface-2 px-4 py-3">
                  <div className="inline-flex items-center gap-2 font-display text-base font-bold">
                    {isPantry ? (
                      <>
                        <Package className="h-4 w-4 text-leaf-700" />
                        <span>Already in your pantry</span>
                      </>
                    ) : (
                      <>
                        <Store className="h-4 w-4 text-leaf-700" />
                        <span>{g.store}</span>
                      </>
                    )}
                  </div>
                  {storeLeft === 0 && !isPantry ? (
                    <Stamp tone="green" className="stamp-in py-0.5 text-[10px]">
                      Store cleared ✓
                    </Stamp>
                  ) : (
                    <span className={cn("font-mono text-[11px] font-bold uppercase tabular-nums", storeLeft === 0 ? "badge-green" : "badge-gray")}>
                      {storeLeft === 0 ? "Done" : `${storeLeft} left`}
                    </span>
                  )}
                </header>

                <StorePrep hint={hints.find((h) => h.storeName === g.store)} onShowCard={setShowCard} />

                <div className="divide-y divide-dashed divide-line">
                  {g.aisles.map(([aisle, rows]) => {
                    const aisleChecked = rows.filter((r) => r.checked).length;
                    const aisleCleared = !isPantry && rows.length > 0 && aisleChecked === rows.length;
                    const aislePct = rows.length ? Math.round((aisleChecked / rows.length) * 100) : 0;
                    return (
                      <div key={aisle}>
                        <div className="relative bg-paper-2/45 px-4 py-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                              {aisle}
                            </span>
                            {aisleCleared ? (
                              <Stamp tone="green" className="stamp-in py-0 text-[9.5px]">
                                Aisle cleared ✓
                              </Stamp>
                            ) : (
                              !isPantry && (
                                <span className="font-mono text-[10px] font-bold tabular-nums text-ink-soft">
                                  {aisleChecked}/{rows.length}
                                </span>
                              )
                            )}
                          </div>
                          {!isPantry && (
                            <div className="mt-1 h-[2px] w-full overflow-hidden rounded-full bg-line/50" aria-hidden>
                              <div className="ribbon-fill h-full" style={{ width: `${aislePct}%` }} />
                            </div>
                          )}
                        </div>
                        <ul className="divide-y divide-line/60">
                          {rows.map((i) => (
                            <li
                              key={i.id}
                              className={cn(
                                "group flex min-h-[54px] items-center gap-3 px-4 py-2.5 transition hover:bg-paper-2/35",
                                i.checked && "opacity-60",
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => toggle(i)}
                                aria-label={i.checked ? "Uncheck" : "Check"}
                                aria-pressed={i.checked}
                                className={cn(
                                  "grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-lg border-2 transition active:scale-95",
                                  i.checked
                                    ? "border-leaf-600 bg-leaf-600 text-on-accent shadow-xs"
                                    : "border-line-strong bg-surface hover:border-leaf-600",
                                )}
                              >
                                {i.checked && <Check className="h-4 w-4 stroke-[2.75]" />}
                              </button>

                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-semibold leading-snug">
                                  <span className={cn("ink-strike", i.checked && "ink-strike-done text-ink-soft")}>
                                    {i.qty !== 1 && <span className="mr-1.5 font-mono text-xs font-bold tabular-nums text-leaf-700">{i.qty}×</span>}
                                    {i.label}
                                  </span>
                                  {i.unitLabel && <span className="ml-1.5 font-mono text-[11px] font-normal text-ink-soft">({i.unitLabel})</span>}
                                </div>
                                {i.detail && (
                                  <div className="mt-0.5 text-xs text-ink-soft">
                                    {i.detail}
                                    {i.checked && i.checkedBy && i.checkedBy !== me ? " · checked by a housemate" : ""}
                                  </div>
                                )}
                                {i.cartStatus === "kroger" && (
                                  <div className="mt-1 inline-flex items-center gap-1 rounded bg-leaf-50 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-leaf-700">
                                    In your Kroger cart
                                  </div>
                                )}
                                {i.cartStatus === "kroger_missing" && !i.checked && (
                                  <div className="mt-1 inline-flex items-center gap-1 rounded bg-citrus-100 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-citrus-600">
                                    Not found at Kroger, still to buy
                                  </div>
                                )}
                              </div>

                              <div className="shrink-0 text-right font-mono text-sm tabular-nums">
                                {i.storeName !== "Pantry" && <div className="font-bold">{fmtMoney(i.estPriceCents)}</div>}
                                {i.retailPriceCents > i.estPriceCents && (
                                  <div className="text-[11px] text-ink-soft line-through">{fmtMoney(i.retailPriceCents)}</div>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => remove(i)}
                                disabled={showOffline}
                                className="btn-ghost -mr-2 h-9 w-9 p-0 text-ink-soft opacity-65 transition hover:text-tomato-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                                aria-label="Remove"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="text-center font-mono text-[11px] text-ink-soft">
        List v{version} · estimates come from this week&apos;s ads; in-store prices can differ.
        {hasWalmart && <> Walmart prices are Walmart.com&apos;s prices from the last 24 hours; your store&apos;s can differ, and the price on Walmart.com is the one that applies.</>}
      </div>

      {/* Send to Cart Modal */}
      <Modal open={cartOpen} onClose={() => { setCartOpen(false); setHandoff(null); }} title="Send your list to a cart">
        <p className="text-sm leading-relaxed text-ink-soft">
          <b className="font-mono text-ink tabular-nums">{open.length}</b> open items · about{" "}
          <b className="font-mono text-ink tabular-nums">{fmtMoney(est)}</b> by our estimate from store ads (not a quote from any retailer). {SPONSORSHIP_POLICY.listCommission}
        </p>
        <div className="mt-4 space-y-2.5">
          {instacartConfigured ? (
            <div className="rounded-xl border border-line bg-surface-2 p-3.5">
              <InstacartCta busy={cartBusy === "instacart"} onClick={() => cart("instacart")} />
              <p className="mt-2.5 text-center text-xs leading-relaxed text-ink-soft">
                Sends your list to Instacart as a shopping list. Nothing is added to a cart or bought until you pick a store and check out there; prices and fees are Instacart&apos;s and will differ from our estimates.
              </p>
            </div>
          ) : (
            <CartBtn
              busy={cartBusy === "instacart"}
              onClick={() => cart("instacart")}
              title="Instacart (search links)"
              body="Opens Instacart searches for your items. Nothing is added to a cart; you add each item yourself, at Instacart's prices."
            />
          )}
          <CartBtn
            busy={cartBusy === "walmart"}
            onClick={() => cart("walmart")}
            title={hasWalmart ? "Walmart (adds Walmart-priced items to your cart)" : "Walmart (search links)"}
            body={hasWalmart ? "Adds the items we priced at Walmart to your walmart.com cart; anything else opens as a search. Check your cart before you check out; Walmart.com's prices apply." : "Opens a Walmart search. Nothing is added to a cart; you add each item yourself, at Walmart's prices."}
          />
          {kroger === "connected" && (
            <CartBtn
              busy={cartBusy === "kroger"}
              onClick={() => cart("kroger")}
              title="Kroger family stores (adds to your cart)"
              body="Adds the items Kroger finds to your Kroger cart, then shows which were added and which were not. Check your cart before you check out; Kroger's prices apply."
            />
          )}
          {kroger === "available" && (
            <a
              href="/api/integrations/kroger/connect"
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 p-3.5 text-left transition hover:border-leaf-600/50 hover:bg-paper-2"
            >
              <span>
                <span className="block font-bold">Connect Kroger</span>
                <span className="mt-0.5 block text-xs text-ink-soft">
                  Sign in once; after that we add the items Kroger finds to your Kroger cart and tell you which it could not find
                </span>
              </span>
              <ExternalLink className="h-4 w-4 shrink-0 text-ink-soft" />
            </a>
          )}
        </div>
        {handoff && (
          <p className="mt-3 text-xs text-ink-soft">
            When the order arrives, upload its e-receipt with Scan receipt to log what you really paid and saved.
          </p>
        )}
        {handoff && ("added" in handoff ? (
          <Alert tone="success" className="mt-4">
            Added {handoff.added.length} {handoff.added.length === 1 ? "item" : "items"} to your Kroger cart and checked{" "}
            {handoff.added.length === 1 ? "it" : "them"} off.
            {handoff.missed.length
              ? ` Kroger didn't have ${handoff.missed.length}: ${handoff.missed.join(", ")}. Those stay on your list, marked "Not found at Kroger".`
              : ""}{" "}
            <a className="underline" href={handoff.cartUrl} target="_blank" rel="noopener">Open cart</a>
          </Alert>
        ) : (
          <Alert tone="info" className="mt-4">
            {handoff.note} <a className="underline" href={handoff.url} target="_blank" rel="noopener">Open again</a>
          </Alert>
        ))}
      </Modal>

      {/* Finish Trip Modal */}
      <Modal open={doneOpen} onClose={() => setDoneOpen(false)} title="Finish this trip">
        <div className="ticket-edge border-leaf-600/45 bg-leaf-50/85 p-4 text-sm text-leaf-900">
          <div className="font-display text-base font-bold">Fastest: snap the receipt</div>
          <p className="mt-1 text-xs leading-relaxed">
            We check off what you bought, use what you really paid, and count only savings the store backs up.
          </p>
          <ReceiptScanner variant="primary" label="Scan receipt" className="mt-3" />
        </div>

        <p className="mt-4 text-sm text-ink-soft">
          Or finish by hand: we&apos;ll save the trip, remember staples you bought so they don&apos;t get re-added, and make your Receipt Flex card.
        </p>

        <div className="mt-4 space-y-1.5 rounded-xl border border-dashed border-line-strong bg-surface-2 p-4 font-mono text-sm">
          <div className="flex justify-between">
            <span className="text-ink-soft">Items checked off</span>
            <b className="tabular-nums">{shop.filter((i) => i.checked).length} / {shop.length}</b>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-soft">Estimated total</span>
            <b className="tabular-nums">
              {fmtMoney(
                shop.filter((i) => i.checked).length
                  ? shop.filter((i) => i.checked).reduce((s, i) => s + i.estPriceCents, 0)
                  : total,
              )}
            </b>
          </div>
        </div>

        <label className="label mt-4">What did the receipt actually say? (optional)</label>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xl font-bold text-leaf-700">$</span>
          <input
            className="input font-mono text-base font-bold tabular-nums"
            inputMode="decimal"
            placeholder="71.58"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
          />
        </div>
        <button type="button" className="btn-accent mt-5 w-full" onClick={finish} disabled={finishing}>
          {finishing ? <Spinner /> : <Share2 className="h-4 w-4" />}Complete trip and get my share card
        </button>
      </Modal>

      <LoyaltyBarcode cardId={showCard} onClose={() => setShowCard(null)} />
    </div>
  );
}

function CartBtn({ title, body, busy, onClick }: { title: string; body: string; busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 p-3.5 text-left transition hover:border-leaf-600/50 hover:bg-paper-2 disabled:opacity-60"
    >
      <span>
        <span className="block font-bold">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-ink-soft">{body}</span>
      </span>
      {busy ? <Spinner /> : <ExternalLink className="h-4 w-4 shrink-0 text-ink-soft" />}
    </button>
  );
}

/** Checkout prep under each store heading: the card to show and the coupons to clip before you go. */
function StorePrep({ hint, onShowCard }: { hint: StoreCardHint | undefined; onShowCard: (id: string) => void }) {
  if (!hint || (!hint.program && !hint.needsCoupon.length)) return null;
  const { card, needsCard, needsCoupon } = hint;
  if (!card && !needsCard.length && !needsCoupon.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-dashed border-line bg-leaf-50/60 px-4 py-2.5 text-xs">
      {card ? (
        <button type="button" className="btn-secondary btn-sm font-mono" onClick={() => onShowCard(card.id)}>
          <ScanBarcode className="h-3.5 w-3.5 text-leaf-700" />
          Show {hint.program ?? "card"} ··{card.last4}
        </button>
      ) : hint.program && (
        <Link href="/app/settings#store-cards" className="btn-ghost btn-sm">
          <CreditCard className="h-3.5 w-3.5" />Add your {hint.program}
        </Link>
      )}
      {needsCard.length > 0 && (
        <span className="font-mono text-[11px] text-ink-soft" title={needsCard.join(", ")}>
          {needsCard.length} sale price{needsCard.length > 1 ? "s" : ""} need{needsCard.length > 1 ? "" : "s"} the card
        </span>
      )}
      {needsCoupon.length > 0 && (
        hint.couponUrl ? (
          <a
            className="btn-ghost btn-sm font-semibold text-citrus-600"
            href={hint.couponUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={needsCoupon.join(", ")}
          >
            <Scissors className="h-3.5 w-3.5" />
            Clip {needsCoupon.length} digital coupon{needsCoupon.length > 1 ? "s" : ""}
            <ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          <span className="inline-flex items-center gap-1 font-semibold text-citrus-600" title={needsCoupon.join(", ")}>
            <Scissors className="h-3.5 w-3.5" />
            Clip {needsCoupon.length} digital coupon{needsCoupon.length > 1 ? "s" : ""} in the {hint.chainName} app
          </span>
        )
      )}
    </div>
  );
}

/**
 * Instacart Developer Platform CTA. Instacart's review requires the approved label ("Shop on Instacart"), the dark,
 * light or white theme, a 46px tall pill with a 29.5px radius and the full-color 22px logo.
 */
function InstacartCta({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="mx-auto flex cursor-pointer items-center justify-center gap-2 px-[18px] font-semibold text-white disabled:opacity-60"
      style={{ height: 46, borderRadius: 29.5, background: "#003D29", minWidth: 220 }}
    >
      {busy ? (
        <Spinner />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/brand/instacart-logo.svg"
          alt=""
          width={22}
          height={22}
          style={{ width: 22, height: 22 }}
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
      <span>Shop on Instacart</span>
    </button>
  );
}