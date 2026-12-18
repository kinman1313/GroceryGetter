"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError } from "@/lib/client";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { Alert, Spinner } from "./ui";

export function AuthForm({ mode, guest = false }: { mode: "login" | "signup"; guest?: boolean }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState(sp.get("invite") ?? "");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      const payload = mode === "signup"
        ? { email: fd.get("email"), password: fd.get("password"), name: fd.get("name"), inviteCode: invite || null, zip: fd.get("zip") || null }
        : { email: fd.get("email"), password: fd.get("password") };
      const res = await api<{ next: string }>(`/api/auth/${mode}`, { method: "POST", json: payload });
      const next = sp.get("next");
      router.push(next && next.startsWith("/") ? next : res.next);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {mode === "login" && sp.get("reset") && !error && <Alert tone="success">Password updated. Sign in with your new password.</Alert>}
      {mode === "signup" && (
        <div><label className="label" htmlFor="name">Your name</label><input id="name" name="name" className="input" required autoComplete="given-name" placeholder="Sam" /></div>
      )}
      <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" className="input" required autoComplete="email" placeholder="you@example.com" /></div>
      <div><label className="label" htmlFor="password">Password</label><input id="password" name="password" type="password" className="input" required minLength={8} autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder={mode === "signup" ? "8+ characters, letters and a number" : "••••••••"} /></div>
      {mode === "signup" && (
        <div className={guest ? "" : "grid grid-cols-2 gap-3"}>
          {!guest && <div><label className="label" htmlFor="zip">ZIP code</label><input id="zip" name="zip" className="input" inputMode="numeric" pattern="\d{5}" placeholder="60614" /></div>}
          <div><label className="label" htmlFor="invite">Household invite (optional)</label><input id="invite" value={invite} onChange={(e) => setInvite(e.target.value.toUpperCase())} className="input uppercase" placeholder="ABC123" /></div>
        </div>
      )}
      <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner />}{mode === "signup" ? "Create my account" : "Sign in"}</button>
      {mode === "signup" ? <p className="text-center text-xs text-ink-soft">By creating an account you agree to the <Link href="/terms" className="underline">Terms of Service</Link> and <Link href="/privacy" className="underline">Privacy Policy</Link>.</p>
        : <>
          <p className="text-center text-sm text-ink-soft" data-testid="login-recovery"><Link className="font-semibold text-leaf-700 underline" href="/forgot-password">Forgot your password?</Link> We&apos;ll email you a reset link, or <a className="underline" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Help getting back into my account")}`}>write to us</a>.</p>
          <p className="text-center text-xs text-ink-soft"><Link href="/privacy" className="underline">Privacy Policy</Link> · <Link href="/terms" className="underline">Terms of Service</Link></p>
        </>}
    </form>
  );
}
