import { readFile } from "node:fs/promises";
import path from "node:path";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { route } from "@/lib/api";
import { tripBySlug } from "@/lib/services/trips";
import type { ReactNode } from "react";

export const runtime = "nodejs";
const fontDir = path.join(process.cwd(), "src/assets/fonts");
let fonts: { regular: Buffer; bold: Buffer } | null = null;
async function loadFonts() { if (!fonts) fonts = { regular: await readFile(path.join(fontDir, "Inter-Regular.ttf")), bold: await readFile(path.join(fontDir, "Inter-Bold.ttf")) }; return fonts; }
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** 1200×630 PNG "Receipt Flex" card for social previews and downloads. */
export const GET = route<{ slug: string }>(async (_req, { params }) => {
  const view = await tripBySlug(params.slug);
  if (!view) return new Response("Not found", { status: 404 });
  const { trip } = view;
  const f = await loadFonts();
  const pct = trip.retailCents ? Math.round((trip.savingsCents / trip.retailCents) * 100) : 0;
  const menu = view.meals.filter((m) => m.mealType === "dinner").slice(0, 7);
  const tree = {
      type: "div", props: { style: { width: 1200, height: 630, display: "flex", flexDirection: "column", background: "#faf8f2", padding: 56, fontFamily: "Inter", color: "#14201a" }, children: [
        { type: "div", props: { style: { display: "flex", justifyContent: "space-between", fontSize: 22, color: "#4b5a52", letterSpacing: 2 }, children: [{ type: "span", props: { children: "RECEIPT FLEX" } }, { type: "span", props: { children: new Date(trip.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }).toUpperCase() } }] } },
        { type: "div", props: { style: { marginTop: 28, fontSize: 56, fontWeight: 700, lineHeight: 1.1, maxWidth: 1080 }, children: view.headline } },
        { type: "div", props: { style: { marginTop: 36, display: "flex", gap: 24 }, children: [
          stat(money(trip.totalCents), "PAID", "#14201a"), stat(money(trip.savingsCents), `SAVED (${pct}%)`, "#1f7a3f"), stat(String(trip.itemCount), "ITEMS", "#14201a"), ...(trip.mealCount ? [stat(String(trip.mealCount), "MEALS", "#14201a")] : []),
        ] } },
        { type: "div", props: { style: { marginTop: 32, display: "flex", flexWrap: "wrap", gap: 10, fontSize: 22, color: "#4b5a52" }, children: menu.map((m) => ({ type: "div", props: { style: { padding: "8px 14px", borderRadius: 999, background: "#ffffff", border: "1px solid #e3ddcd", display: "flex" }, children: `${m.emoji} ${m.name}` } })) } },
        { type: "div", props: { style: { marginTop: "auto", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 24 }, children: [
          { type: "div", props: { style: { display: "flex", alignItems: "center", gap: 12 }, children: [{ type: "div", props: { style: { width: 40, height: 40, borderRadius: 10, background: "#1f7a3f" } } }, { type: "span", props: { style: { fontWeight: 700 }, children: "GroceryGetter" } }, { type: "span", props: { style: { color: "#4b5a52" }, children: "· the inflation buster" } }] } },
          { type: "span", props: { style: { color: "#4b5a52" }, children: trip.storeNames.slice(0, 3).join(" + ") } },
        ] } },
      ] },
    };
  const svg = await satori(tree as unknown as ReactNode,
    { width: 1200, height: 630, fonts: [{ name: "Inter", data: f.regular, weight: 400, style: "normal" }, { name: "Inter", data: f.bold, weight: 700, style: "normal" }] },
  );
  const png = new Resvg(svg, { fitTo: { mode: "width", value: 1200 } }).render().asPng();
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=3600, s-maxage=86400" } });
});

function stat(value: string, label: string, color: string) {
  return { type: "div", props: { style: { display: "flex", flexDirection: "column", padding: "18px 28px", background: "#ffffff", border: "1px solid #e3ddcd", borderRadius: 20, minWidth: 200 }, children: [{ type: "div", props: { style: { fontSize: 48, fontWeight: 700, color }, children: value } }, { type: "div", props: { style: { fontSize: 18, color: "#4b5a52", letterSpacing: 1.5 }, children: label } }] } };
}
