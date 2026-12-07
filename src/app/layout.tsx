import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { env } from "@/lib/env";

const inter = localFont({
  src: [
    { path: "../assets/fonts/Inter-Regular.ttf", weight: "400", style: "normal" },
    { path: "../assets/fonts/Inter-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(env.appUrl),
  title: { default: "GroceryGetter · The Inflation Buster", template: "%s · GroceryGetter" },
  description: "Tell us your macros, family size and budget. We scan every weekly circular within 5 miles, build a 7-day menu from the deepest discounts, and hand you the exact aisle-by-aisle list.",
  openGraph: { siteName: "GroceryGetter", type: "website" },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#1f7a3f", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-dvh font-sans">
        {children}
        <Analytics />
      </body>
    </html>
  );
}
