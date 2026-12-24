"use client";
import { useState } from "react";
import { Users } from "lucide-react";
import { BrandMark } from "@/components/Brand";
import { barcodeBars, tape } from "@/lib/receipt";
import { SAMPLE_TRIPS, pctOff, sampleSummary, type SampleHouseholdSize } from "@/lib/receipt-sample";
import { hapticTick } from "@/lib/haptics";
import { cn } from "./ui";

const SIZES: { size: SampleHouseholdSize; label: string }[] = [
  { size: 1, label: "1 person" },
  { size: 2, label: "2 people" },
  { size: 4, label: "Family of 4" },
];

/**
 * Landing-page hero mockup of a Receipt Flex card. Interactive 1 / 2 / 4 household toggle
 * recalculates pack sizes, shelf price, savings, and total live on thermal paper.
 */
export function ReceiptDemo() {
  const [household, setHousehold] = useState<SampleHouseholdSize>(4);
  const T = SAMPLE_TRIPS[household];
  const s = sampleSummary(T);

  const pickSize = (next: SampleHouseholdSize) => {
    if (next === household) return;
    hapticTick(8);
    setHousehold(next);
  };

  const headlineWho =
    household === 1 ? "1 person" : household === 2 ? "2 people" : "a family of\u00A04";

  return (
    <figure className="fade-up relative mx-auto w-full min-w-0 max-w-md" style={{ animationDelay: "120ms" }} data-receipt-demo>
      <div className="receipt-stage overflow-hidden rounded-[1.75rem] border-2 border-wood-dark/45 shadow-[var(--shadow-card)]">
        <div className="wood-trim" aria-hidden />
        <div className="p-5 pb-7 sm:p-7 sm:pb-9">
          <div className="flex items-center gap-3 pr-16 sm:pr-20">
            <BrandMark size={38} className="ring-2 ring-brass/80" />
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[11px] font-bold tracking-[0.22em] text-citrus-400">RECEIPT FLEX</div>
              <div className="font-mono text-[11px] text-on-banner/80">
                {T.city} {T.zip} · {s.stores.length} stores · {T.miles} mi
              </div>
            </div>
          </div>

          {/* Interactive Household Size Toggle */}
          <div
            className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-on-banner/20 bg-black/15 p-1"
            role="group"
            aria-label="Preview sample receipt by household size"
          >
            <span className="hidden items-center gap-1 pl-2 font-mono text-[10px] font-bold uppercase tracking-wider text-on-banner/75 sm:inline-flex">
              <Users className="h-3 w-3 text-citrus-400" />
              Size
            </span>
            <div className="grid flex-1 grid-cols-3 gap-1">
              {SIZES.map(({ size, label }) => {
                const active = household === size;
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={active}
                    onClick={() => pickSize(size)}
                    className={cn(
                      "cursor-pointer rounded-lg px-2 py-1.5 font-mono text-[11px] font-bold transition",
                      active
                        ? "bg-citrus-400 text-[#19241c] shadow-xs"
                        : "text-on-banner/80 hover:bg-on-banner/10 hover:text-on-banner",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-4 font-display text-xl font-bold leading-snug text-on-banner sm:text-2xl">
            {T.days} days of groceries for {headlineWho}:{" "}
            <span className="font-mono text-citrus-400 tabular-nums">${tape(T.totalCents)}</span>
          </p>

          <article
            key={household}
            className="receipt-paper receipt-tilt fade-up mt-6 px-5 pb-5 pt-4 text-[12.5px] leading-snug sm:px-6 sm:text-[13px]"
            aria-label="Sample receipt"
          >
            <div className="text-center">
              <div className="font-bold tracking-[0.22em]">GROCERYGETTER</div>
              <div className="receipt-faded text-[10px] tracking-[0.14em]">THE INFLATION BUSTER</div>
              <div className="mt-1.5 inline-block border border-dashed border-current px-2 py-0.5 text-[10px] font-bold tracking-[0.2em]">
                SAMPLE TRIP · {household} {household === 1 ? "SHOPPER" : "PEOPLE"}
              </div>
            </div>
            <div className="receipt-rule my-3" />
            {s.byStore.map(({ store, lines }, i) => (
              <div key={store} className={i ? "mt-2.5" : ""}>
                <div className="receipt-faded mb-0.5 text-[11px] font-bold uppercase tracking-wider">{store}</div>
                {lines.map((l) => (
                  <div key={l.label} className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate uppercase">{l.label}</span>
                    <span className="font-bold text-[#1f5a38] text-[11px] tabular-nums">-{pctOff(l.priceCents, l.regCents)}%</span>
                    <span className="w-11 text-right tabular-nums">{tape(l.priceCents)}</span>
                  </div>
                ))}
              </div>
            ))}
            <div className="receipt-faded mt-2 text-[11px] tracking-wide">+ {s.moreItems} MORE ITEMS</div>
            <div className="receipt-rule my-3" />
            <div className="flex justify-between">
              <span>REG. PRICE</span>
              <span className="tabular-nums">{tape(T.regCents)}</span>
            </div>
            <div className="receipt-highlight -mx-2 my-1 flex justify-between rounded px-2 py-0.5 font-bold">
              <span>YOU SAVED ({s.pct}%)</span>
              <span className="tabular-nums">{tape(s.savedCents)}-</span>
            </div>
            <div className="flex justify-between text-base font-bold">
              <span>TOTAL</span>
              <span className="tabular-nums">${tape(T.totalCents)}</span>
            </div>
            <div className="mt-4 flex h-9 justify-center" aria-hidden>
              {barcodeBars(`sample-${T.zip}-${household}`, 40).map((w, i) => (
                <span key={i} style={{ width: w * 2 }} className={i % 2 ? "" : "bg-[#262520]"} />
              ))}
            </div>
            <div className="mt-1.5 text-center text-[11px] tracking-[0.2em]">*** THANK YOU ***</div>
          </article>
        </div>
      </div>

      <div
        className="receipt-sticker absolute -right-2 -top-3 flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 border-dashed border-[#19241c]/35 text-center sm:-right-4 sm:-top-4 sm:h-24 sm:w-24"
        aria-hidden
      >
        <span className="font-mono text-[10px] font-bold uppercase tracking-wider">Saved</span>
        <span className="font-mono text-xl font-extrabold leading-none tabular-nums sm:text-2xl">{s.pct}%</span>
      </div>
      <figcaption className="mt-3 text-center font-mono text-[11px] text-ink-soft">
        Sample card. Yours uses your own list and your stores&apos; real prices.
      </figcaption>
    </figure>
  );
}