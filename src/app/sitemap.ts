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
  ];

  const recipePages: MetadataRoute.Sitemap = RECIPES.map((r) => ({
    url: `${env.appUrl}/recipes/${r.id}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  return [...staticPages, ...recipePages];
}