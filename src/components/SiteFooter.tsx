import Link from "next/link";
import { COPYRIGHT_YEAR } from "@/lib/site";
import { SUPPORT_EMAIL } from "@/lib/legal";

export function SiteFooter({ note }: { note?: string }) {
  return (
    <footer className="border-t border-dashed border-line bg-surface-2/60 py-8 text-center font-mono text-xs text-ink-soft">
      <p>
        © {COPYRIGHT_YEAR} GroceryGetter
        {note ? <> · {note}</> : null}
      </p>
      <p className="mt-2">
        <a href={`mailto:${SUPPORT_EMAIL}`} className="underline underline-offset-2 hover:text-ink">{SUPPORT_EMAIL}</a>
      </p>
      <p className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
        <Link href="/about" className="underline underline-offset-2 hover:text-ink">About</Link>
        <span aria-hidden>·</span>
        <Link href="/contact" className="underline underline-offset-2 hover:text-ink">Contact</Link>
        <span aria-hidden>·</span>
        <Link href="/recipes" className="underline underline-offset-2 hover:text-ink">Recipes</Link>
        <span aria-hidden>·</span>
        <Link href="/pricing" className="underline underline-offset-2 hover:text-ink">Pricing</Link>
        <span aria-hidden>·</span>
        <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy</Link>
        <span aria-hidden>·</span>
        <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms</Link>
      </p>
    </footer>
  );
}
