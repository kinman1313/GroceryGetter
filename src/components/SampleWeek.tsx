import { SAMPLE_WEEK } from "@/data/sample-week";
import { FOOD_PHOTOS, SAMPLE_DINNER_PHOTOS } from "@/data/food-photos";
import { FoodPhoto } from "@/components/FoodPhoto";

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

        <div className="mt-8 -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 lg:grid-cols-7">
          {SAMPLE_WEEK.days.map((row) => {
            const photoId = SAMPLE_DINNER_PHOTOS[row.dinner];
            const photo = photoId ? FOOD_PHOTOS[photoId] : null;
            if (!photo) return null;
            return (
              <figure key={row.day} className="w-36 shrink-0 sm:w-auto">
                <div className="aspect-[4/3] overflow-hidden rounded-xl border border-line bg-paper-2">
                  <FoodPhoto photo={photo} sizes="(max-width: 640px) 144px, (max-width: 1024px) 25vw, 140px" />
                </div>
                <figcaption className="mt-1.5 text-xs leading-snug text-ink-soft">
                  <span className="font-semibold text-ink">{row.day}</span>
                  <span className="mt-0.5 block">{row.dinner}</span>
                </figcaption>
              </figure>
            );
          })}
        </div>
        <p className="mt-3 text-center text-xs text-ink-soft">
          Stock photos of similar dishes from the recipe library. Not customer photos.
        </p>

        <div className="mt-10 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="card-ledger overflow-hidden">
            <div className="border-b border-dashed border-line px-5 py-3 text-xs font-bold uppercase tracking-wider text-ink-soft">
              Sample menu · not a live plan
            </div>
            <div className="divide-y divide-dashed divide-line">
              {SAMPLE_WEEK.days.map((row) => (
                <div key={row.day} className="grid gap-1 px-5 py-3 sm:grid-cols-[7rem_1fr]">
                  <div className="text-xs font-bold uppercase tracking-wider text-leaf-700">{row.day}</div>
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
            <div className="border-b border-dashed border-line px-5 py-3 text-xs font-bold uppercase tracking-wider text-ink-soft">
              Sample shopping list · not a live list
            </div>
            <div className="space-y-5 p-5">
              {SAMPLE_WEEK.stores.map((store) => (
                <div key={store.name}>
                  <h3 className="font-display text-lg font-bold">{store.name}</h3>
                  {store.aisles.map((aisle) => (
                    <div key={aisle.aisle} className="mt-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-ink-soft">{aisle.aisle}</div>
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
