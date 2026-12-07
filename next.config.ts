import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["@libsql/client", "@resvg/resvg-js", "tesseract.js", "pdf-parse", "libsql"],
  outputFileTracingIncludes: {
    "/api/share/[slug]/image": ["./src/assets/fonts/*.ttf", "./src/assets/brand/logo-128.png"],
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.flipp.com" },
      { protocol: "http", hostname: "**.wishabi.net" },
      { protocol: "https", hostname: "**.wishabi.net" },
    ],
  },
};

export default nextConfig;
