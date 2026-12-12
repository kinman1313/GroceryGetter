"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/client";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { Alert, Spinner } from "./ui";

/** Two steps of getting back in: ask for an emailed link, then choose a new password from it. */
export function PasswordResetForm({ mode, token }: { mode: "request" | "reset"; token?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      if (mode === "request") {
        const r = await api<{ message: string }>("/api/auth/forgot", { method: "POST", json: { email: fd.get("email") } });
        setSent(r.message);
      } else {
        const r = await api<{ next: string }>("/api/auth/reset", { method: "POST", json: { token, password: fd.get("password") } });
        router.push(r.next);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
    }
    setBusy(false);
  }

  if (mode === "request" && sent) {
    return (
      <div className="space-y-3" data-testid="forgot-sent">
        <Alert tone="success">{sent}</Alert>
        <p className="text-sm text-ink-soft">Nothing in your inbox after a few minutes? Check spam, or <a className="font-semibold text-leaf-700 underline" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Help getting back into my account")}`}>email us</a> and we&apos;ll help.</p>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {mode === "request" ? (
        <div><label className="label" htmlFor="email">Email</label><input id="email" name="email" type="email" className="input" required autoComplete="email" placeholder="you@example.com" /></div>
      ) : (
        <div><label className="label" htmlFor="password">New password</label><input id="password" name="password" type="password" className="input" required minLength={8} autoComplete="new-password" placeholder="8+ characters, letters and a number" /></div>
      )}
      <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner />}{mode === "request" ? "Email me a reset link" : "Save new password"}</button>
      {mode === "reset" && <p className="text-center text-xs text-ink-soft">Link expired? <Link href="/forgot-password" className="underline">Request a new one</Link>.</p>}
    </form>
  );
}
