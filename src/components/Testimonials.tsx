import { TESTIMONIALS, type Testimonial } from "@/data/testimonials";

/** Renders only when real quotes are supplied. Empty by default so the homepage never invents proof. */
export function Testimonials({ items = TESTIMONIALS }: { items?: Testimonial[] }) {
  if (!items.length) return null;
  return (
    <section className="border-b border-line bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-center font-display text-3xl font-bold">What shoppers say</h2>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {items.map((item) => (
            <blockquote key={`${item.name}:${item.quote}`} className="card-ledger p-5">
              <p className="text-sm leading-relaxed text-ink">&ldquo;{item.quote}&rdquo;</p>
              <footer className="mt-3 font-mono text-xs font-bold text-ink-soft">
                {item.name}
                {item.detail ? ` · ${item.detail}` : ""}
              </footer>
            </blockquote>
          ))}
        </div>
      </div>
    </section>
  );
}
