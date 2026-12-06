import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: env.appUrl, changeFrequency: "weekly", priority: 1 }, { url: `${env.appUrl}/pricing`, changeFrequency: "monthly", priority: 0.8 }, { url: `${env.appUrl}/signup`, priority: 0.6 }];
}
