import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "About",
  description: "GroceryGetter turns this week's local grocery ads into deals, meal plans, and shopping lists for US households.",
  alternates: { canonical: "/about" },
};

export const dynamic = "force-dynamic";

export default function AboutPage() {
  return (
    <main className="min-h-dvh">
      <div className="wood-trim" aria-hidden />
      <SiteHeader maxWidth="max-w-3xl" />
      <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">About GroceryGetter</h1>
        <p className="mt-4 text-base leading-relaxed text-ink-soft">
          GroceryGetter is a budget meal planner for shoppers in the United States. It reads the weekly grocery ads near your ZIP code, shows unit prices, and helps you shop from a shared list.
        </p>
        <h2 className="mt-10 font-display text-2xl font-bold">What you can do</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink-soft">
          <li>See this week&apos;s grocery deals near you, with unit prices and how they compare with the usual price.</li>
          <li>Keep a household shopping list and pantry. Those stay free.</li>
          <li>On Pro, or during the free trial, get a 7-day meal plan built from that week&apos;s discounts and an aisle-by-aisle list for each store.</li>
        </ul>
        <h2 className="mt-10 font-display text-2xl font-bold">What we do not claim</h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          Prices come from retailers&apos; published ads and can differ in the store. Savings are estimates. Meal plans are general information, not medical advice. Always check labels if someone you cook for has an allergy.
        </p>
        {/* TODO(owner): legal business name, if the product is operated by a registered company. */}
        {/* TODO(owner): public mailing address or city, if you want it listed. */}
        {/* TODO(owner): founder names or company history, only if you want those published. */}
        <p className="mt-8 text-sm text-ink-soft">
          Questions: <Link href="/contact" className="font-semibold text-leaf-700 underline underline-offset-2">Contact</Link>
          {" · "}
          <Link href="/pricing" className="font-semibold text-leaf-700 underline underline-offset-2">Pricing</Link>
        </p>
      </article>
      <SiteFooter />
    </main>
  );
}
