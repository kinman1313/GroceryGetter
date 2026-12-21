import { BrandMark } from "@/components/Brand";
import { barcodeBars, tape } from "@/lib/receipt";
import { SAMPLE_TRIP as T, pctOff, sampleSummary } from "@/lib/receipt-sample";

/**
 * Landing-page hero mockup of a Receipt Flex card. The paper matches the real share page (thermal paper, torn ends,
 * stays warm thermal-white in every theme); the stage behind it uses the theme's banner colors so it fits all themes.
 */
export function ReceiptDemo() {
  const s = sampleSummary();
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

          <p className="mt-4 font-display text-xl font-bold leading-snug text-on-banner sm:text-2xl">
            {T.days} days of groceries for a family of&nbsp;{T.household}:{" "}
            <span className="font-mono text-citrus-400 tabular-nums">${tape(T.totalCents)}</span>
          </p>

          <article className="receipt-paper receipt-tilt mt-6 px-5 pb-5 pt-4 text-[12.5px] leading-snug sm:px-6 sm:text-[13px]" aria-label="Sample receipt">
            <div className="text-center">
              <div className="font-bold tracking-[0.22em]">GROCERYGETTER</div>
              <div className="receipt-faded text-[10px] tracking-[0.14em]">THE INFLATION BUSTER</div>
              <div className="mt-1.5 inline-block border border-dashed border-current px-2 py-0.5 text-[10px] font-bold tracking-[0.2em]">
                SAMPLE TRIP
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
              {barcodeBars(`sample-${T.zip}`, 40).map((w, i) => (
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