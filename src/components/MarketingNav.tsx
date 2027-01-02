"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu, X } from "lucide-react";
import { HERO_CTA } from "@/lib/site";
import { ThemeToggle } from "./Theme";
import { TryItButton } from "./GuestPrompts";

type ViewerNav = { href: string; label: string } | null;

export function MarketingNav({ viewer }: { viewer: ViewerNav }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      <nav className="hidden items-center gap-2 text-sm sm:flex" aria-label="Site">
        <ThemeToggle />
        <Link href="/recipes" className="btn-ghost">Recipes</Link>
        <Link href="/pricing" className="btn-ghost">Pricing</Link>
        {viewer ? (
          <Link href={viewer.href} className="btn-primary whitespace-nowrap">
            {viewer.label}
            <ArrowRight className="h-4 w-4" />
          </Link>
        ) : (
          <>
            <Link href="/login" className="btn-ghost whitespace-nowrap">Sign in</Link>
            <TryItButton size="sm">{HERO_CTA}</TryItButton>
          </>
        )}
      </nav>

      <div className="flex shrink-0 items-center gap-1 sm:hidden">
        {viewer ? (
          <Link href={viewer.href} className="btn-primary btn-sm whitespace-nowrap">{viewer.label}</Link>
        ) : (
          <TryItButton size="sm" showArrow={false} className="whitespace-nowrap px-2">{HERO_CTA}</TryItButton>
        )}
        <button
          type="button"
          className="btn-ghost btn-sm h-9 w-9 px-0"
          aria-expanded={open}
          aria-controls="mobile-site-menu"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {open && (
        <div
          id="mobile-site-menu"
          className="absolute inset-x-0 top-full z-40 border-b border-line bg-surface px-4 py-3 shadow-[var(--shadow-card)] sm:hidden"
        >
          <nav className="flex flex-col gap-1 text-sm" aria-label="Mobile">
            <Link href="/recipes" className="rounded-lg px-3 py-2.5 font-semibold hover:bg-paper-2" onClick={() => setOpen(false)}>Recipes</Link>
            <Link href="/pricing" className="rounded-lg px-3 py-2.5 font-semibold hover:bg-paper-2" onClick={() => setOpen(false)}>Pricing</Link>
            <Link href="/about" className="rounded-lg px-3 py-2.5 font-semibold hover:bg-paper-2" onClick={() => setOpen(false)}>About</Link>
            <Link href="/contact" className="rounded-lg px-3 py-2.5 font-semibold hover:bg-paper-2" onClick={() => setOpen(false)}>Contact</Link>
            {!viewer && (
              <Link href="/login" className="rounded-lg px-3 py-2.5 font-semibold hover:bg-paper-2" onClick={() => setOpen(false)}>Sign in</Link>
            )}
            <div className="mt-1 flex items-center justify-between rounded-lg px-3 py-2">
              <span className="font-semibold">Theme</span>
              <ThemeToggle />
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}
