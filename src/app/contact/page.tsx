import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { SUPPORT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Contact",
  description: "Email GroceryGetter support about your account, billing, privacy, or the weekly ads.",
  alternates: { canonical: "/contact" },
};

export const dynamic = "force-dynamic";

export default function ContactPage() {
  return (
    <main className="min-h-dvh">
      <div className="wood-trim" aria-hidden />
      <SiteHeader maxWidth="max-w-3xl" />
      <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">Contact</h1>
        <p className="mt-4 text-base leading-relaxed text-ink-soft">
          Email is the support channel listed in the Privacy Policy and Terms of Service.
        </p>
        <p className="mt-6 text-lg">
          <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-leaf-700 underline underline-offset-4">{SUPPORT_EMAIL}</a>
        </p>
        <p className="mt-4 text-sm leading-relaxed text-ink-soft">
          Use that address for account help, billing questions, privacy requests, and problems with a plan or list. For refunds, the Terms say payments are non-refundable except where the law requires otherwise; email anyway if something went wrong and we will look at it.
        </p>
        {/* TODO(owner): support hours or expected reply time, if you want them published. */}
        {/* TODO(owner): phone number, if you offer phone support. */}
        {/* TODO(owner): legal business name and mailing address, if required for your notices. */}
        <p className="mt-8 text-sm text-ink-soft">
          <Link href="/privacy" className="underline underline-offset-2">Privacy Policy</Link>
          {" · "}
          <Link href="/terms" className="underline underline-offset-2">Terms of Service</Link>
        </p>
      </article>
      <SiteFooter />
    </main>
  );
}
