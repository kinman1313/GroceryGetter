import { SAMPLE_WEEK } from "@/data/sample-week";

export function SampleWeek() {
  return (
    <section className="border-b border-line bg-surface" aria-labelledby="sample-week-heading">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="text-center">
          <span className="badge-amber">{SAMPLE_WEEK.label}</span>
          <h2 id="sample-week-heading" className="mt-2 font-display text-3xl font-bold">
            A sample week of meals and a store-by-store list
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
            {SAMPLE_WEEK.note} Shown for a {SAMPLE_WEEK.household} in {SAMPLE_WEEK.city} {SAMPLE_WEEK.zip}.
            The 7-day menu and aisle-by-aisle list are Pro features.
          </p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="card-ledger overflow-hidden">
            <div className="border-b border-dashed border-line px-5 py-3 font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">
              Sample menu · not a live plan
            </div>
            <div className="divide-y divide-dashed divide-line">
              {SAMPLE_WEEK.days.map((row) => (
                <div key={row.day} className="grid gap-1 px-5 py-3 sm:grid-cols-[7rem_1fr]">
                  <div className="font-mono text-xs font-bold uppercase tracking-wider text-leaf-700">{row.day}</div>
                  <div className="text-sm text-ink">
                    <span className="text-ink-soft">Breakfast:</span> {row.breakfast}
                    <span className="mx-2 text-line-strong" aria-hidden>·</span>
                    <span className="text-ink-soft">Lunch:</span> {row.lunch}
                    <span className="mx-2 text-line-strong" aria-hidden>·</span>
                    <span className="text-ink-soft">Dinner:</span> {row.dinner}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card-ledger overflow-hidden">
            <div className="border-b border-dashed border-line px-5 py-3 font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">
              Sample shopping list · not a live list
            </div>
            <div className="space-y-5 p-5">
              {SAMPLE_WEEK.stores.map((store) => (
                <div key={store.name}>
                  <h3 className="font-display text-lg font-bold">{store.name}</h3>
                  {store.aisles.map((aisle) => (
                    <div key={aisle.aisle} className="mt-2">
                      <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">{aisle.aisle}</div>
                      <ul className="mt-1 space-y-1 text-sm">
                        {aisle.items.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ))}
              <p className="text-xs text-ink-soft">The sample receipt in the hero uses the same sample trip totals.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
