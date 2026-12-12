import { requireViewer } from "@/lib/auth";
import { ShoppingList } from "@/components/ShoppingList";
import { krogerConnected } from "@/lib/services/kroger";
import { env } from "@/lib/env";
import { repairPlanAllergens } from "@/lib/services/plan";

export const metadata = { title: "Shopping list" };

export default async function ListPage({ searchParams }: { searchParams: Promise<{ kroger?: string }> }) {
  const v = await requireViewer();
  const sp = await searchParams;
  // A meal that breaks a household allergy is replaced (and its ingredients leave the list) before the list loads.
  await repairPlanAllergens(v.household.id, v.user.id).catch((e) => console.error("[list] allergen check failed:", (e as Error).message));
  const kroger = env.kroger.enabled ? (await krogerConnected(v.user.id)) ? "connected" : "available" : "off";
  return <ShoppingList me={v.user.id} householdName={v.household.name} kroger={kroger} krogerFlash={sp.kroger ?? null} instacartConfigured={Boolean(env.instacart.apiKey)} />;
}
