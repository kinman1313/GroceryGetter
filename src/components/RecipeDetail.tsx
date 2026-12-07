"use client";
import { useEffect, useState } from "react";
import { Clock, Users } from "lucide-react";
import type { Recipe, RecipeIngredient, CanonicalProduct } from "@/db/schema";
import { api, fmtServings } from "@/lib/client";
import { Spinner, Alert } from "./ui";
import { fmtQty } from "@/lib/normalize/units";

type Data = { recipe: Recipe; ingredients: (RecipeIngredient & { product: CanonicalProduct })[] };

export function RecipeDetail({ id, servings }: { id: string; servings?: number }) {
  const [state, setState] = useState<{ id: string; data: Data | null; error: string | null }>({ id, data: null, error: null });
  useEffect(() => { let live = true; api<Data>(`/api/recipes/${id}`).then((d) => { if (live) setState({ id, data: d, error: null }); }).catch((e) => { if (live) setState({ id, data: null, error: e.message }); }); return () => { live = false; }; }, [id]);
  const data = state.id === id ? state.data : null;
  const error = state.id === id ? state.error : null;
  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) return <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>;
  const { recipe, ingredients } = data;
  const scale = servings ? servings / recipe.servings : 1;
  return (
    <div className="space-y-5">
      <div><div className="text-3xl">{recipe.emoji}</div><h3 className="mt-1 text-xl font-bold">{recipe.name}</h3><p className="mt-1 text-sm text-ink-soft">{recipe.description}</p>
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-ink-soft"><span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{recipe.prepMinutes + recipe.cookMinutes} min ({recipe.prepMinutes} prep)</span><span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" />{fmtServings(servings ?? recipe.servings)} servings</span><span>{recipe.cuisine}</span>{recipe.dietTags.filter((t) => !["poultry", "beef", "pork", "fish", "red_meat", "dairy", "egg", "nuts", "soy", "gluten"].includes(t)).map((t) => <span key={t} className="chip px-2 py-0.5 text-[11px]">{t.replace(/_/g, " ")}</span>)}</div></div>
      <div className="grid gap-5 sm:grid-cols-[1fr_1.4fr]">
        <div><h4 className="mb-2 text-sm font-bold">Ingredients</h4><ul className="space-y-1 text-sm">{ingredients.map((i) => <li key={i.id} className="flex justify-between gap-2"><span>{i.product.name.split("(")[0].trim()}{i.optional && <span className="text-ink-soft"> (optional)</span>}{i.note && <span className="text-ink-soft"> · {i.note}</span>}</span><span className="shrink-0 tabular-nums text-ink-soft">{fmtQty(Math.round(i.qty * scale * 100) / 100, i.product.baseUnit)}</span></li>)}</ul></div>
        <div><h4 className="mb-2 text-sm font-bold">Method</h4><ol className="list-decimal space-y-2 pl-5 text-sm">{recipe.instructions.map((s, n) => <li key={n}>{s}</li>)}</ol></div>
      </div>
    </div>
  );
}
