import { route, json } from "@/lib/api";
import { requireViewer } from "@/lib/auth";
import { recipeDetail } from "@/lib/services/plan";

export const GET = route<{ id: string }>(async (_req, { params }) => {
  await requireViewer();
  return json(await recipeDetail(params.id));
});
