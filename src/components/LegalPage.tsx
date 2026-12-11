import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "@/components/Brand";

export const LEGAL_UPDATED = "December 11, 2026";

/** Shared shell for /privacy and /terms: plain, readable, linked to each other. */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between"><Brand /><Link href="/pricing" className="btn-ghost">Pricing</Link></div>
      <article className="mt-10 space-y-4 text-sm leading-relaxed text-ink-soft [&_h2]:mt-8 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_a]:font-semibold [&_a]:text-leaf-700 [&_b]:text-ink">
        <h1 className="text-3xl font-bold tracking-tight text-ink">{title}</h1>
        <p className="text-xs">Last updated {LEGAL_UPDATED}</p>
        {children}
      </article>
      <LegalFooter />
    </main>
  );
}

export function LegalFooter() {
  return (
    <footer className="mt-12 border-t border-line py-8 text-center text-xs text-ink-soft">
      © {new Date().getFullYear()} GroceryGetter · <Link href="/pricing" className="underline">Pricing</Link> · <Link href="/privacy" className="underline">Privacy</Link> · <Link href="/terms" className="underline">Terms</Link>
    </footer>
  );
}
