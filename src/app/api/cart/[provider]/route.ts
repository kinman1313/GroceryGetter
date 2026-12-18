import { z } from "zod";
import { route, body, json, fail } from "@/lib/api";
import { requireMember } from "@/lib/auth";
import { instacartHandoff, walmartHandoff } from "@/lib/services/cart";
import { krogerAddListToCart } from "@/lib/services/kroger";

export const POST = route<{ provider: string }>(async (req, { params }) => {
  const v = await requireMember("send your list to a store");
  const { listId, retailerSlug, locationId } = await body(req, z.object({ listId: z.string(), retailerSlug: z.string().nullable().optional(), locationId: z.string().nullable().optional() }));
  if (params.provider === "instacart") return json(await instacartHandoff(v.user.id, v.household.id, listId, retailerSlug));
  if (params.provider === "walmart") return json(await walmartHandoff(v.user.id, v.household.id, listId));
  if (params.provider === "kroger") return json(await krogerAddListToCart(v.user.id, v.household.id, listId, locationId ?? null));
  return fail(404, "Unknown provider");
});
