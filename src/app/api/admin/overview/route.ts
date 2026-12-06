import { route, json } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { adminOverview } from "@/lib/services/admin";

export const GET = route(async () => { await requireAdmin(); return json(await adminOverview()); });
