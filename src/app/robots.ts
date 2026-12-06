import type { MetadataRoute } from "next";
import { env } from "@/lib/env";
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: ["/", "/pricing", "/share/"], disallow: ["/app", "/admin", "/api", "/onboarding"] }], sitemap: `${env.appUrl}/sitemap.xml` };
}
