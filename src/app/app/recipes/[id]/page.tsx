import { RecipeDetail } from "@/components/RecipeDetail";
import { requireViewer } from "@/lib/auth";

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  await requireViewer();
  const { id } = await params;
  return <div className="card mx-auto max-w-3xl p-6"><RecipeDetail id={id} /></div>;
}
