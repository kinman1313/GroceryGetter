"use client";
import { useState } from "react";
import { Plus, X, Check, Search, Package, Sparkles } from "lucide-react";
import type { PantryItem } from "@/db/schema";
import { api, timeAgo } from "@/lib/client";
import { Alert, Spinner, cn } from "./ui";

export function PantryManager({ initial, quickPicks }: { initial: PantryItem[]; quickPicks: { id: string; name: string }[] }) {
  const [items, setItems] = useState(initial);
  const [label, setLabel] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const have = new Set(items.map((i) => i.canonicalId).filter(Boolean));
  const stockedQuickCount = quickPicks.filter((q) => have.has(q.id)).length;

  const visibleItems = filter.trim()
    ? items.filter((i) => i.label.toLowerCase().includes(filter.trim().toLowerCase()))
    : items;

  async function add(l: string, canonicalId?: string) {
    setBusy(canonicalId ?? "add");
    setError(null);
    try {
      const r = await api<{ item: PantryItem }>("/api/pantry", { method: "POST", json: { label: l, canonicalId } });
      setItems((xs) => [r.item, ...xs.filter((x) => x.id !== r.item.id)]);
      setLabel("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function remove(i: PantryItem) {
    setItems((xs) => xs.filter((x) => x.id !== i.id));
    await api(`/api/pantry/${i.id}`, { method: "DELETE" }).catch(() => setItems((xs) => [i, ...xs]));
  }

  return (
    <div className="space-y-6">
      {/* Tactile Quick-Add Composer */}
      <div className="card overflow-hidden">
        <div className="wood-trim" aria-hidden />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (label.trim()) add(label.trim());
          }}
          className="p-4 sm:p-5"
        >
          <label className="label" htmlFor="pantry-add">Add to your kitchen stock</label>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              id="pantry-add"
              className="input flex-1"
              placeholder="Add an item you have: soy sauce, rice, frozen peas…"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <button type="submit" className="btn-primary shrink-0 sm:px-6" disabled={busy === "add" || !label.trim()}>
              {busy === "add" ? <Spinner /> : <Plus className="h-4 w-4" />}
              Add item
            </button>
          </div>
        </form>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {/* Common Staples Board */}
      <section className="card-ledger p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dashed border-line pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-citrus-600" />
            <h2 className="font-display text-lg font-bold">Common staples</h2>
          </div>
          <span className="badge-green tabular-nums">
            {stockedQuickCount}/{quickPicks.length} stocked
          </span>
        </div>
        <p className="mt-2 text-xs text-ink-soft">
          Tap once to mark staples you already have in your cupboards or freezer.
        </p>
        <div className="mt-3.5 flex flex-wrap gap-2">
          {quickPicks.map((q) => {
            const isStocked = have.has(q.id);
            const isLoading = busy === q.id;
            return (
              <button
                key={q.id}
                type="button"
                disabled={isStocked || isLoading}
                onClick={() => add(q.name, q.id)}
                className={cn(
                  "chip gap-1.5",
                  isStocked && "chip-on cursor-default opacity-75",
                )}
              >
                {isLoading ? (
                  <Spinner className="h-3 w-3" />
                ) : isStocked ? (
                  <Check className="h-3.5 w-3.5 text-leaf-700" />
                ) : (
                  <Plus className="h-3.5 w-3.5 text-ink-soft" />
                )}
                <span>{q.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Stocked Inventory Ledger */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-dashed border-line bg-surface-2/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-leaf-700" />
            <h2 className="font-display text-lg font-bold">Stocked inventory</h2>
            <span className="badge-gray tabular-nums">{items.length}</span>
          </div>
          {items.length >= 6 && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter pantry…"
                aria-label="Filter pantry items"
                className="input min-h-[36px] py-1.5 pl-9 text-xs"
              />
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <div className="ledger-grid p-8 text-center">
            <div className="ticket-edge mx-auto max-w-md space-y-2 p-6">
              <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-citrus-600">
                Shelf Empty
              </div>
              <p className="font-display text-lg font-bold text-ink">No pantry items logged yet</p>
              <p className="text-sm text-ink-soft">
                Tap any common staple above or type what&apos;s in your kitchen so we don&apos;t put it on your shopping list.
              </p>
            </div>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-soft">
            No pantry items match &ldquo;{filter}&rdquo;.
          </div>
        ) : (
          <ul className="divide-y divide-dashed divide-line">
            {visibleItems.map((i) => (
              <li
                key={i.id}
                className="group flex items-center justify-between gap-3 px-5 py-3 text-sm transition hover:bg-surface-2/70"
              >
                <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-leaf-600/75" aria-hidden />
                  <span className="truncate font-semibold text-ink">{i.label}</span>
                  <span className="ledger-leader mx-1 hidden flex-1 sm:block" aria-hidden />
                  <span className="shrink-0 font-mono text-[11px] text-ink-soft">
                    added {timeAgo(i.updatedAt)}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-ghost btn-sm h-8 w-8 shrink-0 px-0 text-ink-soft hover:bg-tomato-100/70 hover:text-tomato-600"
                  onClick={() => remove(i)}
                  aria-label={`Remove ${i.label}`}
                  title="Remove from pantry"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}