import { requireViewer } from "@/lib/auth";
import { listPantry, PANTRY_QUICK_PICKS } from "@/lib/services/pantry";
import { PantryManager } from "@/components/PantryManager";
import { BrandMark } from "@/components/Brand";

export const metadata = { title: "Pantry" };

export default async function PantryPage() {
  const v = await requireViewer();
  const items = await listPantry(v.household.id);
  return (
    <div className="fade-up space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-dashed border-line pb-5">
        <div>
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-citrus-600">
            <BrandMark size={20} className="p-[1px] ring-1" />
            <span>Kitchen Stock · Pantry Ledger</span>
          </div>
          <h1 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight">Pantry</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-soft">
            What you already have on hand. The planner skips these automatically, and staples you buy get logged here when you finish a trip.
          </p>
        </div>
        <div className="rounded-xl border border-line-strong/80 bg-surface-2 px-4 py-2.5 text-right shadow-[var(--shadow-tactile-sm)]">
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink-soft">On Hand</div>
          <div className="font-mono text-xl font-bold tabular-nums text-leaf-700">
            {items.length} <span className="text-xs font-semibold text-ink-soft">{items.length === 1 ? "item" : "items"}</span>
          </div>
        </div>
      </div>

      <PantryManager initial={items} quickPicks={PANTRY_QUICK_PICKS} />
    </div>
  );
}