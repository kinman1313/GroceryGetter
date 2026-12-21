import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { tripBySlug } from "@/lib/services/trips";
import { Brand, BrandMark } from "@/components/Brand";
import { ThemeToggle } from "@/components/Theme";
import { approx, isEstimate, barcodeBars, qtyPrefix, savingsEstimated, tape, type ReceiptLine } from "@/lib/receipt";
import { ShareActions } from "@/components/ShareActions";
import { getViewer } from "@/lib/auth";

export const dynamic = "force-dynamic";
const SHOWN_LINES = 10;
const MEAL: Record<string, string> = { breakfast: "B", lunch: "L", dinner: "D", snack: "S" };

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const v = await tripBySlug(slug);
  if (!v) return { title: "Receipt not found" };
  return {
    title: v.headline,
    description: v.sub,
    openGraph: {
      title: v.headline,
      description: v.sub,
      images: [{ url: `/api/share/${slug}/image`, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: v.headline,
      description: v.sub,
      images: [`/api/share/${slug}/image`],
    },
  };
}

export default async function SharePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mine?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const [view, viewer] = await Promise.all([tripBySlug(slug), getViewer()]);
  if (!view) notFound();
  const { trip } = view;
  const mine = Boolean(sp.mine && viewer && viewer.household.id === trip.householdId);
  const days = [...new Set(view.meals.map((m) => m.dayIndex))];
  const pct = trip.retailCents ? Math.round((trip.savingsCents / trip.retailCents) * 100) : 0;
  const date = new Date(trip.completedAt).toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric" });
  // Store by store, like separate tapes stapled together; the first few lines show, the rest unroll on tap.
  const ordered = [...new Set(view.lines.map((l) => l.storeName))].flatMap((st) => view.lines.filter((l) => l.storeName === st));
  const multiStore = new Set(ordered.map((l) => l.storeName)).size > 1;
  const shown = ordered.slice(0, SHOWN_LINES);
  const folded = ordered.slice(SHOWN_LINES);
  const est = view.lines.length ? savingsEstimated(view.lines) : trip.savingsCents > 0;

  return (
    <main className="min-h-dvh">
      <div className="wood-trim" aria-hidden />
      <header className="border-b border-line bg-surface/85 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Brand tagline />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href={viewer ? "/app" : "/signup"} className="btn-primary btn-sm">
              {viewer ? "Open app" : "Try it free"}
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        {mine && (
          <div className="ticket-edge mb-6 flex items-center gap-2.5 border-leaf-600/45 bg-leaf-50/85 p-4 text-sm font-medium text-leaf-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-leaf-700" />
            <span>Trip saved. Staples you bought are now in your pantry. Share your card below.</span>
          </div>
        )}

        <div className="text-center">
          <span className="badge-amber">Receipt Flex</span>
          <h1 className="mt-2 font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {view.headline}
          </h1>
          <p className="mt-2 font-mono text-xs text-ink-soft sm:text-sm">{view.sub}</p>
        </div>

        {/* Framed Station Wagon Pine Receipt Stage */}
        <div className="relative mx-auto mt-7 max-w-lg">
          <div className="receipt-stage overflow-hidden rounded-[1.75rem] border-2 border-wood-dark/45 shadow-[var(--shadow-card)]">
            <div className="wood-trim" aria-hidden />
            <div className="px-4 py-7 sm:px-8 sm:py-9">
              <article
                className="receipt-paper mx-auto max-w-md px-5 pb-6 pt-5 text-[13px] leading-snug sm:px-7 sm:text-sm"
                aria-label="Receipt"
              >
                <div className="flex flex-col items-center text-center">
                  <BrandMark size={44} className="grayscale contrast-125" />
                  <div className="mt-2 text-lg font-bold tracking-[0.22em]">GROCERYGETTER</div>
                  <div className="receipt-faded text-[11px] tracking-[0.14em]">THE INFLATION BUSTER</div>
                  {trip.storeNames.slice(0, 3).map((n) => (
                    <div key={n} className="receipt-faded text-xs uppercase">
                      {n.replace(/\s*\(near [^)]*\)\s*$/i, "")}
                    </div>
                  ))}
                </div>

                <div className="receipt-faded mt-2.5 flex justify-between text-xs tabular-nums">
                  <span>{date}</span>
                  <span>TRIP #{trip.shareSlug.toUpperCase()}</span>
                </div>
                <div className="receipt-rule my-3" />

                <ReceiptLines lines={shown} multiStore={multiStore} />

                {folded.length > 0 && (
                  <details className="group mt-1">
                    <summary className="receipt-faded cursor-pointer list-none py-1 text-xs font-bold tracking-wide underline decoration-dashed underline-offset-4 group-open:hidden">
                      + {folded.length} MORE ITEM{folded.length === 1 ? "" : "S"} · TAP TO UNROLL
                    </summary>
                    <ReceiptLines lines={folded} multiStore={multiStore} continued={shown.at(-1)?.storeName} />
                  </details>
                )}

                <div className="receipt-rule my-3" />
                <div className="flex justify-between">
                  <span>REG. PRICE</span>
                  <span className="tabular-nums">{approx(est)}{tape(trip.retailCents)}</span>
                </div>
                <div className="receipt-highlight -mx-2 my-1 flex justify-between rounded px-2 py-0.5 font-bold">
                  <span>YOU SAVED ({pct}%)</span>
                  <span className="tabular-nums">{approx(est)}{tape(trip.savingsCents)}-</span>
                </div>
                {trip.taxCents ? (
                  <div className="flex justify-between">
                    <span>TAX</span>
                    <span className="tabular-nums">{tape(trip.taxCents)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between text-lg font-bold">
                  <span>TOTAL</span>
                  <span className="tabular-nums">${tape(trip.totalCents)}</span>
                </div>

                <div className="receipt-rule my-3" />
                <div className="receipt-faded text-center text-xs tracking-wide">
                  {trip.itemCount} ITEMS{trip.mealCount ? ` · ${trip.mealCount} MEALS` : ""}
                </div>
                {trip.receiptId && (
                  <div className="mt-1.5 text-center text-[10px] font-bold tracking-wide text-[#1f5a38]" data-testid="receipt-verified">
                    ✓ PAID TOTAL FROM THE STORE&apos;S OWN RECEIPT
                  </div>
                )}
                {est && (
                  <div className="receipt-faded mt-1.5 text-center text-[10px] leading-snug">
                    ~ ESTIMATED: WE DON&apos;T HAVE THIS STORE&apos;S REGULAR PRICE YET, SO WE USED A TYPICAL U.S. PRICE
                  </div>
                )}

                {view.meals.length > 0 && (
                  <div className="mt-4 border-t border-dashed border-current/30 pt-3">
                    <div className="text-center text-xs font-bold tracking-[0.2em]">THE MENU</div>
                    <div className="mt-2 space-y-1 text-xs">
                      {days.map((d) => (
                        <div key={d}>
                          <span className="font-bold">DAY {d + 1}</span>{" "}
                          <span className="receipt-faded">
                            {view.meals
                              .filter((m) => m.dayIndex === d)
                              .map((m) => `${MEAL[m.mealType] ?? ""} ${m.name}`)
                              .join(" · ")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-4 flex h-12 justify-center" aria-hidden>
                  {barcodeBars(trip.shareSlug).map((w, i) => (
                    <span key={i} style={{ width: w * 2 }} className={i % 2 ? "" : "bg-[#262520]"} />
                  ))}
                </div>
                <div className="mt-2 text-center text-xs tracking-[0.2em]">*** THANK YOU ***</div>
                <div className="receipt-faded mt-1 text-center text-[10px] uppercase tracking-widest">
                  {view.householdName} · yourgrocerygetter.com
                </div>
              </article>
            </div>
          </div>

          {pct > 0 && (
            <div
              className="receipt-sticker absolute -right-2 -top-3 flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 border-dashed border-[#19241c]/35 text-center sm:-right-4 sm:-top-4 sm:h-24 sm:w-24"
              aria-hidden
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider">Saved</span>
              <span className="font-mono text-xl font-extrabold leading-none tabular-nums sm:text-2xl">{pct}%</span>
            </div>
          )}
        </div>

        <ShareActions slug={slug} headline={view.headline} mine={mine} tripId={trip.id} />

        {!viewer && (
          <div className="receipt-stage mt-8 overflow-hidden rounded-3xl border-2 border-wood-dark/45 shadow-[var(--shadow-card)]">
            <div className="wood-trim" aria-hidden />
            <div className="p-6 text-center sm:p-8">
              <div className="font-display text-2xl font-bold text-on-banner">Want the same list for your ZIP?</div>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-on-banner/85">
                GroceryGetter reads every grocery ad within 5 miles and builds a week of meals from what&apos;s actually cheap. Free to start.
              </p>
              <Link href={`/signup?ref=${slug}`} className="btn-banner btn-lg mt-5">
                Get my deals<ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

/** Item lines with a store heading wherever the store changes (skipped when it continues from the lines above). */
function ReceiptLines({ lines, multiStore, continued }: { lines: ReceiptLine[]; multiStore: boolean; continued?: string }) {
  return (
    <div>
      {lines.map((l, i) => {
        const saved = l.retailCents - l.priceCents;
        const heading = multiStore && l.storeName !== (i ? lines.at(i - 1)?.storeName : continued);
        return (
          <div key={i}>
            {heading && (
              <div className={`receipt-faded mb-1 text-xs font-bold uppercase tracking-wider ${i ? "mt-2.5" : ""}`}>
                {l.storeName}
              </div>
            )}
            <div className="flex justify-between gap-3">
              <span className="min-w-0 truncate uppercase">
                {qtyPrefix(l.qty)}{l.label}
              </span>
              <span className="tabular-nums">{tape(l.priceCents)}</span>
            </div>
            {saved > 0 && (
              <div className="receipt-faded flex justify-between pl-4 text-xs">
                <span>YOU SAVED</span>
                <span className="tabular-nums">{approx(isEstimate(l.retailBasis))}{tape(saved)}-</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}