export function InstallHowTo() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-12 sm:px-6" aria-labelledby="install-heading">
      <div className="card-ledger p-6 sm:p-8">
        <h2 id="install-heading" className="font-display text-2xl font-bold">Add GroceryGetter to your home screen</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
          GroceryGetter is a web app. You can keep it on your phone like an app icon. There is no App Store or Play Store download.
        </p>
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <div>
            <h3 className="font-display text-lg font-bold">iPhone (Safari)</h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-ink-soft">
              <li>Open yourgrocerygetter.com in Safari.</li>
              <li>Tap the Share button.</li>
              <li>Tap Add to Home Screen, then Add.</li>
            </ol>
          </div>
          <div>
            <h3 className="font-display text-lg font-bold">Android (Chrome)</h3>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-ink-soft">
              <li>Open yourgrocerygetter.com in Chrome.</li>
              <li>Tap the menu (three dots).</li>
              <li>Tap Install app or Add to Home screen, then confirm.</li>
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
