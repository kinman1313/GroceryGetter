import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
import { RECIPES } from "@/data/recipes";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const staticPages: MetadataRoute.Sitemap = [
    { url: env.appUrl, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${env.appUrl}/recipes`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${env.appUrl}/pricing`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${env.appUrl}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${env.appUrl}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${env.appUrl}/about`, lastModified: now, changeFrequency: "yearly", priority: 0.4 },
    { url: `${env.appUrl}/contact`, lastModified: now, changeFrequency: "yearly", priority: 0.4 },
    { url: `${env.appUrl}/recipes/meals/breakfast`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${env.appUrl}/recipes/meals/lunch`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${env.appUrl}/recipes/meals/dinner`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${env.appUrl}/recipes/meals/snack`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${env.appUrl}/recipes/diets/vegetarian`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${env.appUrl}/recipes/diets/vegan`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${env.appUrl}/recipes/diets/high-protein`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${env.appUrl}/recipes/diets/gluten-free`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${env.appUrl}/recipes/diets/dairy-free`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${env.appUrl}/recipes/diets/kid-friendly`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
  ];

  const recipePages: MetadataRoute.Sitemap = RECIPES.map((r) => ({
    url: `${env.appUrl}/recipes/${r.id}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  return [...staticPages, ...recipePages];
}