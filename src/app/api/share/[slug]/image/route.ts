import { readFile } from "node:fs/promises";
import path from "node:path";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { route } from "@/lib/api";
import { tripBySlug } from "@/lib/services/trips";
import { approx, isEstimate, barcodeBars, fit, qtyPrefix, savingsEstimated, tape, topLines } from "@/lib/receipt";
import type { ReactNode } from "react";

export const runtime = "nodejs";
const fontDir = path.join(process.cwd(), "src/assets/fonts");
type Fonts = { regular: Buffer; bold: Buffer; mono: Buffer; monoBold: Buffer };
let fonts: Fonts | null = null;
async function loadFonts(): Promise<Fonts> {
  if (!fonts) {
    const [regular, bold, mono, monoBold] = await Promise.all(["Inter-Regular.ttf", "Inter-Bold.ttf", "IBMPlexMono-Regular.ttf", "IBMPlexMono-Bold.ttf"].map((f) => readFile(path.join(fontDir, f))));
    fonts = { regular, bold, mono, monoBold };
  }
  return fonts;
}
let logoUri: string | null = null;
async function loadLogo() { if (!logoUri) logoUri = `data:image/png;base64,${(await readFile(path.join(process.cwd(), "src/assets/brand/logo-128.png"))).toString("base64")}`; return logoUri; }

type Node = { type: string; props: Record<string, unknown> };
type Child = Node | string | null | false;
const h = (type: string, style: Record<string, unknown>, ...children: Child[]): Node => {
  const kids = children.filter((c): c is Node | string => Boolean(c));
  return { type, props: { style: { display: "flex", ...style }, children: kids.length === 1 ? kids[0] : kids } };
};

// Card geometry. The receipt is a strip of thermal paper laid on the brand green, tilted a little, its tail running off the bottom edge.
const W = 1200, H = 630;
const PAPER = "#fbf9f2", INK = "#2b2b28", FADED = "#6f6d66";
const RX = 64, RY = 34, RW = 484, PAD = 30;
const COLS = 34; // characters across the paper at 20px IBM Plex Mono (0.6em advance) inside the padding
const SHOWN = 4; // item lines printed before "+ N MORE ITEMS"

/** Torn top edge: paper-coloured teeth, drawn as an SVG strip. */
function tornEdge(width: number) {
  const tooth = 14;
  let d = `M0 12`;
  for (let x = 0; x < width; x += tooth) d += ` L${x + tooth / 2} 0 L${Math.min(width, x + tooth)} 12`;
  d += ` L${width} 14 L0 14 Z`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='14' viewBox='0 0 ${width} 14'><path d='${d}' fill='${PAPER}'/></svg>`)}`;
}

const row = (left: string, right: string, style: Record<string, unknown> = {}) =>
  h("div", { justifyContent: "space-between", width: "100%", ...style }, h("span", {}, left), h("span", {}, right));
const rule = () => h("div", { width: "100%", margin: "10px 0", borderTop: `2px dashed ${FADED}`, opacity: 0.55 });

/** 1200×630 PNG "Receipt Flex" card for social previews and downloads: a printed receipt beside the headline. */
export const GET = route<{ slug: string }>(async (_req, { params }) => {
  const view = await tripBySlug(params.slug);
  if (!view) return new Response("Not found", { status: 404 });
  const { trip } = view;
  const [f, logo] = await Promise.all([loadFonts(), loadLogo()]);
  const pct = trip.retailCents ? Math.round((trip.savingsCents / trip.retailCents) * 100) : 0;
  const date = new Date(trip.completedAt).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" });
  const shown = topLines(view.lines, SHOWN);
  // Old trips (before line items were kept) have no lines: their savings were always against typical prices.
  const est = view.lines.length ? savingsEstimated(view.lines) : trip.savingsCents > 0;
  const more = trip.itemCount - shown.length;
  const stores = trip.storeNames.length ? trip.storeNames.slice(0, 2).map((n) => fit(storeName(n), COLS)) : ["YOUR LOCAL STORES"];
  const dinners = view.meals.filter((m) => m.mealType === "dinner").map((m) => m.name);
  const menu = dinners.length ? menuLine(dinners, 120) : "";

  const items: Child[] = shown.flatMap((l) => {
    const saved = l.retailCents - l.priceCents;
    return [
      row(fit(qtyPrefix(l.qty) + l.label, COLS - 9), tape(l.priceCents)),
      saved > 0 ? row("   YOU SAVED", `${approx(isEstimate(l.retailBasis))}${tape(saved)}-`, { fontSize: 17, color: FADED }) : null,
    ];
  });

  const receipt = h("div", { position: "absolute", left: RX, top: RY, width: RW, height: H + 80, flexDirection: "column", transform: "rotate(-1deg)", boxShadow: "0 18px 40px rgba(0,0,0,0.35)" },
    { type: "img", props: { src: tornEdge(RW), width: RW, height: 14, style: { position: "absolute", top: -13, left: 0, width: RW, height: 14 } } },
    h("div", { flexDirection: "column", alignItems: "center", width: "100%", height: "100%", background: PAPER, padding: `18px ${PAD}px`, fontFamily: "Plex Mono", fontSize: 20, lineHeight: 1.32, color: INK },
      { type: "img", props: { src: logo, width: 52, height: 52, style: { width: 52, height: 52, borderRadius: 999, filter: "grayscale(100%) contrast(1.2)" } } },
      h("div", { marginTop: 6, fontSize: 26, fontWeight: 700, letterSpacing: 3 }, "GROCERYGETTER"),
      h("div", { fontSize: 15, color: FADED, letterSpacing: 1 }, "THE INFLATION BUSTER"),
      ...stores.map((n) => h("div", { fontSize: 15, color: FADED }, n)),
      row(date, `TRIP #${trip.shareSlug.toUpperCase()}`, { fontSize: 15, color: FADED, marginTop: 4 }),
      rule(),
      ...items,
      more > 0 ? h("div", { width: "100%", fontSize: 17, color: FADED, marginTop: 2 }, `+ ${more} MORE ITEM${more === 1 ? "" : "S"}`) : null,
      rule(),
      row("REG. PRICE", `${approx(est)}${tape(trip.retailCents)}`),
      // A highlighter swipe over the line worth bragging about.
      row(`YOU SAVED (${pct}%)`, `${approx(est)}${tape(trip.savingsCents)}-`, { fontWeight: 700, background: "rgba(255, 221, 64, 0.75)", margin: "2px -8px", padding: "0 8px", borderRadius: 4, transform: "rotate(-0.6deg)" }),
      row("TOTAL", `$${tape(trip.totalCents)}`, { fontSize: 27, fontWeight: 700, marginTop: 4 }),
      rule(),
      h("div", { fontSize: 17, color: FADED, letterSpacing: 1 }, `${trip.itemCount} ITEMS${trip.mealCount ? ` · ${trip.mealCount} MEALS` : ""}${trip.receiptId ? " · PER STORE RECEIPT" : ""}${est ? " · ~ EST." : ""}`),
      h("div", { marginTop: 10, height: 54, alignItems: "stretch" }, ...barcodeBars(trip.shareSlug).map((w, i) => h("div", { width: w * 2, background: i % 2 ? "transparent" : INK }))),
      h("div", { marginTop: 8, fontSize: 17, letterSpacing: 2 }, "*** THANK YOU ***"),
    ),
  );

  const side = h("div", { position: "absolute", left: 630, top: 56, width: 520, height: H - 56 - 48, flexDirection: "column", color: "#ffffff", fontFamily: "Inter" },
    h("div", { fontSize: 20, letterSpacing: 4, color: "#f2c14e", fontWeight: 700 }, "RECEIPT FLEX"),
    h("div", { marginTop: 14, fontSize: 44, fontWeight: 700, lineHeight: 1.12 }, view.headline),
    h("div", { marginTop: 22, alignItems: "baseline", gap: 14 },
      h("span", { fontSize: 64, fontWeight: 700, color: "#7ee2a1" }, `$${tape(trip.savingsCents)}`),
      h("span", { fontSize: 24, color: "rgba(255,255,255,0.8)" }, `saved · ${pct}% off`),
    ),
    menu ? h("div", { marginTop: 12, fontSize: 20, lineHeight: 1.35, color: "rgba(255,255,255,0.75)" }, menu) : null,
    h("div", { flexGrow: 1 }),
    h("div", { alignItems: "center", gap: 12, fontSize: 24 },
      { type: "img", props: { src: logo, width: 44, height: 44, style: { width: 44, height: 44, borderRadius: 999 } } },
      h("span", { fontWeight: 700 }, "yourgrocerygetter.com"),
    ),
  );

  const tree = h("div", { width: W, height: H, position: "relative", overflow: "hidden", backgroundImage: "linear-gradient(135deg, #0b2616 0%, #145130 100%)" }, receipt, side);
  const svg = await satori(tree as unknown as ReactNode, {
    width: W, height: H,
    fonts: [
      { name: "Inter", data: f.regular, weight: 400, style: "normal" }, { name: "Inter", data: f.bold, weight: 700, style: "normal" },
      { name: "Plex Mono", data: f.mono, weight: 400, style: "normal" }, { name: "Plex Mono", data: f.monoBold, weight: 700, style: "normal" },
    ],
  });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng();
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=3600, s-maxage=86400" } });
});

/** "Fiesta Mart (near 75013)" → "Fiesta Mart": the zip hint is for the app, not the tape. */
const storeName = (n: string) => n.replace(/\s*\(near [^)]*\)\s*$/i, "").trim() || n;

/** "On the menu: A, B and 4 more", cut to fit about two lines. */
function menuLine(names: string[], max: number) {
  const picked: string[] = [];
  for (const n of names) {
    const next = [...picked, n].join(", ");
    if (`On the menu: ${next}`.length > max - 14 && picked.length) break;
    picked.push(n);
  }
  const rest = names.length - picked.length;
  return `On the menu: ${picked.join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`;
}
