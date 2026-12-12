import { BrandMark } from "@/components/Brand";
import { barcodeBars, tape } from "@/lib/receipt";
import { SAMPLE_TRIP as T, pctOff, sampleSummary } from "@/lib/receipt-sample";

/**
 * Landing-page hero mockup of a Receipt Flex card. The paper matches the real share page (thermal paper, torn ends,
 * stays paper-white in every theme); the stage behind it uses the theme's banner colors so it fits Light, Dark and Emerald.
 */
export function ReceiptDemo() {
  const s = sampleSummary();
  return (
    <figure className="fade-up relative mx-auto w-full min-w-0 max-w-md" style={{ animationDelay: "120ms" }} data-receipt-demo>
      <div className="receipt-stage rounded-[1.75rem] p-5 pb-7 shadow-[var(--shadow-card)] sm:p-7 sm:pb-9">
        <div className="flex items-center gap-3 pr-16 sm:pr-20">
          <BrandMark size={36} className="ring-2 ring-on-banner/20" />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold tracking-[0.25em] text-citrus-400">RECEIPT FLEX</div>
            <div className="text-xs text-on-banner/75">{T.city} {T.zip} · {s.stores.length} stores · {T.miles} mi</div>
          </div>
        </div>
        <p className="mt-4 text-xl font-bold leading-snug text-on-banner sm:text-2xl">
          {T.days} days of groceries for a family of&nbsp;{T.household}: <span className="text-citrus-400">${tape(T.totalCents)}</span>
        </p>

        <article className="receipt-paper receipt-tilt mt-6 px-5 pb-5 pt-4 text-[12.5px] leading-snug sm:px-6 sm:text-[13px]" aria-label="Sample receipt">
          <div className="text-center">
            <div className="font-bold tracking-[0.2em]">GROCERYGETTER</div>
            <div className="receipt-faded text-[11px] tracking-wide">THE INFLATION BUSTER</div>
            <div className="mt-1 inline-block border border-current px-1.5 text-[10px] font-bold tracking-[0.2em]">SAMPLE TRIP</div>
          </div>
          <div className="receipt-rule my-3" />
          {s.byStore.map(({ store, lines }, i) => (
            <div key={store} className={i ? "mt-2" : ""}>
              <div className="receipt-faded mb-0.5 text-[11px] font-bold uppercase tracking-wide">{store}</div>
              {lines.map((l) => (
                <div key={l.label} className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate uppercase">{l.label}</span>
                  <span className="receipt-faded text-[11px] tabular-nums">-{pctOff(l.priceCents, l.regCents)}%</span>
                  <span className="w-11 text-right tabular-nums">{tape(l.priceCents)}</span>
                </div>
              ))}
            </div>
          ))}
          <div className="receipt-faded mt-2 text-[11px] tracking-wide">+ {s.moreItems} MORE ITEMS</div>
          <div className="receipt-rule my-3" />
          <div className="flex justify-between"><span>REG. PRICE</span><span className="tabular-nums">{tape(T.regCents)}</span></div>
          <div className="receipt-highlight -mx-2 my-0.5 flex justify-between rounded px-2 font-bold"><span>YOU SAVED ({s.pct}%)</span><span className="tabular-nums">{tape(s.savedCents)}-</span></div>
          <div className="flex justify-between text-base font-bold"><span>TOTAL</span><span className="tabular-nums">${tape(T.totalCents)}</span></div>
          <div className="mt-4 flex h-9 justify-center" aria-hidden>{barcodeBars(`sample-${T.zip}`, 40).map((w, i) => <span key={i} style={{ width: w * 2 }} className={i % 2 ? "" : "bg-[#2b2b28]"} />)}</div>
          <div className="mt-1.5 text-center text-[11px] tracking-[0.2em]">*** THANK YOU ***</div>
        </article>
      </div>

      <div className="receipt-sticker absolute -right-2 -top-3 flex h-20 w-20 flex-col items-center justify-center rounded-full text-center sm:-right-4 sm:-top-4 sm:h-24 sm:w-24" aria-hidden>
        <span className="text-[10px] font-bold uppercase tracking-wider">Saved</span>
        <span className="text-xl font-extrabold leading-none sm:text-2xl">{s.pct}%</span>
      </div>
      <figcaption className="mt-3 text-center text-xs text-ink-soft">Sample card. Yours uses your own list and your stores&apos; real prices.</figcaption>
    </figure>
  );
}
