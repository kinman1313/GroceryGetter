import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "./Brand";
import { LEGAL_UPDATED } from "@/lib/legal";

/** Shared layout for the Privacy Policy and Terms of Service: readable measure, numbered sections, a table of contents. */
export function LegalPage({ title, intro, sections }: { title: string; intro: ReactNode; sections: { id: string; title: string; body: ReactNode }[] }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between"><Brand /><Link href="/" className="btn-ghost">Home</Link></div>
      <article className="legal mt-10">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-ink-soft">Last updated {LEGAL_UPDATED}</p>
        <div className="mt-6">{intro}</div>
        <nav aria-label="Contents" className="card mt-8 p-5">
          <div className="text-xs font-bold uppercase tracking-wide text-ink-soft">Contents</div>
          <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{sections.map((s, i) => <li key={s.id}><a className="hover:underline" href={`#${s.id}`}>{i + 1}. {s.title}</a></li>)}</ol>
        </nav>
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} className="mt-10 scroll-mt-6">
            <h2 className="text-xl font-bold">{i + 1}. {s.title}</h2>
            <div className="mt-3">{s.body}</div>
          </section>
        ))}
      </article>
      <footer className="mt-16 border-t border-line pt-6 text-center text-xs text-ink-soft">
        <Link href="/about" className="underline">About</Link> · <Link href="/contact" className="underline">Contact</Link> · <Link href="/privacy" className="underline">Privacy Policy</Link> · <Link href="/terms" className="underline">Terms of Service</Link> · <Link href="/pricing" className="underline">Pricing</Link>
      </footer>
    </main>
  );
}
