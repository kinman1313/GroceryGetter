import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/pricing", "/recipes", "/recipes/", "/share/", "/privacy", "/terms"],
        disallow: ["/app", "/admin", "/api", "/onboarding", "/login", "/forgot-password", "/reset-password"],
      },
    ],
    sitemap: `${env.appUrl}/sitemap.xml`,
    host: env.appUrl,
  };
}