import { route } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { priceHistoryCsv } from "@/lib/prices/store";

/** Download every recorded price as CSV (admins only). */
export const GET = route(async () => {
  await requireAdmin();
  const day = new Date().toISOString().slice(0, 10);
  return new Response(priceHistoryCsv(), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="grocerygetter-price-history-${day}.csv"`, "cache-control": "no-store" },
  });
});
