import { requireViewer } from "@/lib/auth";
import { listPantry, PANTRY_QUICK_PICKS } from "@/lib/services/pantry";
import { PantryManager } from "@/components/PantryManager";

export const metadata = { title: "Pantry" };

export default async function PantryPage() {
  const v = await requireViewer();
  const items = await listPantry(v.household.id);
  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-bold">Pantry</h1><p className="text-sm text-ink-soft">What you already have. The planner skips these, and staples you buy get remembered here automatically when you finish a trip.</p></div>
      <PantryManager initial={items} quickPicks={PANTRY_QUICK_PICKS} />
    </div>
  );
}
