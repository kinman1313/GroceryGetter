"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, MapPin, ShoppingCart, Sparkles, Ticket } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { PRO_TRIAL_DAYS } from "@/lib/auth/access";
import { HERO_CTA } from "@/lib/site";
import { Alert, Spinner, cn } from "./ui";

/** Landing-page hero command bar: integrated 5-digit ZIP field + Harvest Gold primary CTA. */
export function HeroZipStart({ children }: { children?: React.ReactNode }) {
  const router = useRouter();
  const [zip, setZip] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const clean = zip.trim();
    if (clean.length > 0 && !/^\d{5}$/.test(clean)) {
      setError("Enter a 5-digit US ZIP code (or leave it blank to pick next).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ next: string }>("/api/auth/guest", {
        method: "POST",
        json: clean ? { zip: clean } : {},
      });
      router.push(r.next);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full max-w-lg">
      <label htmlFor="hero-zip" className="mb-1.5 block text-sm font-semibold text-ink">
        Your ZIP code
      </label>
      <div className="flex flex-col gap-1.5 rounded-2xl border-2 border-leaf-600/55 bg-surface p-1.5 shadow-[var(--shadow-card)] transition focus-within:border-leaf-600 focus-within:ring-4 focus-within:ring-leaf-100/80 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-leaf-700" />
          <input
            id="hero-zip"
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={5}
            value={zip}
            onChange={(e) => {
              setZip(e.target.value.replace(/\D/g, "").slice(0, 5));
              if (error) setError(null);
            }}
            placeholder="Enter ZIP"
            className="min-h-[52px] w-full rounded-xl bg-transparent pl-10 pr-3 font-mono text-lg font-bold tracking-[0.14em] tabular-nums text-ink outline-none placeholder:font-sans placeholder:text-base placeholder:font-medium placeholder:tracking-normal placeholder:text-ink-soft"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          data-testid="try-it"
          className="btn-accent btn-lg shrink-0 whitespace-nowrap"
        >
          {busy ? <Spinner /> : <ShoppingCart className="h-4 w-4 shrink-0" />}
          <span>{children ?? HERO_CTA}</span>
          {!busy && <ArrowRight className="h-4 w-4 shrink-0" />}
        </button>
      </div>
      {error && (
        <Alert tone="error" className="mt-2.5">
          {error} <Link href="/signup" className="underline">Create a free account</Link>
        </Alert>
      )}
    </form>
  );
}

/** Landing-page button: starts a guest session and drops the visitor straight into setup. */
export function TryItButton({
  className,
  children,
  variant = "primary",
  size = "lg",
  showArrow = true,
}: {
  className?: string;
  children?: React.ReactNode;
  variant?: "primary" | "secondary" | "banner" | "accent";
  size?: "sm" | "lg";
  showArrow?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ next: string }>("/api/auth/guest", { method: "POST" });
      router.push(r.next);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }
  const sizeCls = size === "sm" ? "btn-sm" : "btn-lg";
  const cls =
    variant === "banner"
      ? `btn-banner ${sizeCls}`
      : variant === "accent"
        ? `btn-accent ${sizeCls}`
        : variant === "secondary"
          ? `btn-secondary ${sizeCls}`
          : `btn-primary ${sizeCls}`;
  return (
    <div className="inline-flex flex-col items-start gap-2">
      <button type="button" onClick={go} disabled={busy} data-testid="try-it" className={cn(cls, className)}>
        {busy ? <Spinner /> : null}
        {children ?? HERO_CTA}
        {!busy && showArrow && <ArrowRight className="h-4 w-4" />}
      </button>
      {error && (
        <Alert tone="error" className="max-w-sm">
          {error} <Link href="/signup" className="underline">Create a free account</Link>
        </Alert>
      )}
    </div>
  );
}

/** Shown on every app page while someone is trying the app: styled as a perforated supermarket Day Pass ticket. */
export function GuestBanner() {
  return (
    <div
      data-testid="guest-banner"
      className="border-b-2 border-dashed border-citrus-600/45 bg-citrus-100/90 px-4 py-2.5 text-sm text-ink"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center">
          <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border border-wood/30 bg-citrus-400 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#19241c] sm:mt-0">
            <Ticket className="h-3 w-3" />Day Pass
          </span>
          <p className="min-w-0 flex-1 leading-snug">
            <b>You&apos;re trying GroceryGetter.</b> Nothing is saved yet: create an account to keep your plan, list and pantry.{" "}
            <b>Pro is free for {PRO_TRIAL_DAYS} days</b>, no card.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/login" className="btn-ghost btn-sm">Sign in</Link>
          <Link href="/signup" data-testid="guest-signup" className="btn-primary btn-sm">
            <Sparkles className="h-3.5 w-3.5" />Create free account
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Stands in for a page that only makes sense with an account (receipts, household, billing). */
export function GuestWall({ title, body }: { title: string; body: string }) {
  return (
    <div data-testid="guest-wall" className="ticket-edge mx-auto flex max-w-xl flex-col items-center p-8 text-center shadow-[var(--shadow-card)] sm:p-10">
      <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-wood/25 bg-citrus-100 text-citrus-600 shadow-[var(--shadow-tactile-sm)]">
        <Lock className="h-5 w-5" />
      </div>
      <span className="badge-amber mb-2">Account Required</span>
      <h1 className="font-display text-2xl font-bold">{title}</h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-soft">{body}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2.5">
        <Link href="/signup" className="btn-primary">
          <Sparkles className="h-4 w-4" />Create free account
        </Link>
        <Link href="/app" className="btn-secondary">Keep trying the app</Link>
      </div>
      <p className="mt-4 font-mono text-[11px] text-ink-soft">
        Pro is free for {PRO_TRIAL_DAYS} days · No card needed · Your pantry, plan and list come with you.
      </p>
    </div>
  );
}