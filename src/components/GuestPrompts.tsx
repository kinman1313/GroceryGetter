"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Lock, Sparkles } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { PRO_TRIAL_DAYS } from "@/lib/auth/access";
import { Alert, Spinner, cn } from "./ui";

/** Landing-page button: starts a guest session and drops the visitor straight into setup. */
export function TryItButton({ className, children, variant = "primary" }: { className?: string; children?: React.ReactNode; variant?: "primary" | "secondary" | "banner" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true); setError(null);
    try {
      const r = await api<{ next: string }>("/api/auth/guest", { method: "POST" });
      router.push(r.next);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }
  const cls = variant === "banner" ? "btn-banner btn-lg" : variant === "secondary" ? "btn-secondary btn-lg" : "btn-primary btn-lg";
  return (
    <div className="inline-flex flex-col items-start gap-2">
      <button type="button" onClick={go} disabled={busy} data-testid="try-it" className={cn(cls, className)}>{busy ? <Spinner /> : null}{children ?? "Try it free, no signup"}{!busy && <ArrowRight className="h-4 w-4" />}</button>
      {error && <Alert tone="error" className="max-w-sm">{error} <Link href="/signup" className="underline">Create a free account</Link></Alert>}
    </div>
  );
}

/** Shown on every app page while someone is trying the app: nothing is saved to an account until they sign up. */
export function GuestBanner() {
  return (
    <div data-testid="guest-banner" className="border-b border-citrus-600/30 bg-citrus-100 px-4 py-2.5 text-sm text-ink">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1"><b>You&apos;re trying GroceryGetter.</b> Nothing is saved yet: create an account to keep your plan, list and pantry. <b>Pro is free for {PRO_TRIAL_DAYS} days</b>, no card.</p>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/login" className="btn-ghost btn-sm">Sign in</Link>
          <Link href="/signup" data-testid="guest-signup" className="btn-primary btn-sm"><Sparkles className="h-3.5 w-3.5" />Create free account</Link>
        </div>
      </div>
    </div>
  );
}

/** Stands in for a page that only makes sense with an account (receipts, household, billing). */
export function GuestWall({ title, body }: { title: string; body: string }) {
  return (
    <div data-testid="guest-wall" className="card mx-auto flex max-w-xl flex-col items-center p-10 text-center">
      <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-citrus-100 text-citrus-600"><Lock className="h-5 w-5" /></div>
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-2 max-w-md text-sm text-ink-soft">{body}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link href="/signup" className="btn-primary"><Sparkles className="h-4 w-4" />Create free account</Link>
        <Link href="/app" className="btn-secondary">Keep trying the app</Link>
      </div>
      <p className="mt-3 text-xs text-ink-soft">Pro is free for {PRO_TRIAL_DAYS} days. No card needed. Your pantry, plan and list come with you.</p>
    </div>
  );
}
