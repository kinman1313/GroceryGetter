"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, Lock, User, MapPin, Ticket, Eye, EyeOff, ArrowRight } from "lucide-react";
import { api, ApiError } from "@/lib/client";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { Alert, Spinner } from "./ui";

export function AuthForm({
  mode,
  guest = false,
  referralCode = null,
}: {
  mode: "login" | "signup";
  guest?: boolean;
  referralCode?: string | null;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState(sp.get("invite") ?? "");
  const [showPw, setShowPw] = useState(false);

  const activeRef = referralCode ?? sp.get("ref") ?? null;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    try {
      const payload =
        mode === "signup"
          ? {
              email: fd.get("email"),
              password: fd.get("password"),
              name: fd.get("name"),
              inviteCode: invite || null,
              referralCode: activeRef || null,
              zip: fd.get("zip") || null,
            }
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
      {mode === "login" && sp.get("reset") && !error && (
        <Alert tone="success">Password updated. Sign in with your new password.</Alert>
      )}

      {mode === "signup" && (
        <div>
          <label className="label" htmlFor="name">Your name</label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
            <input
              id="name"
              name="name"
              className="input pl-10"
              required
              autoComplete="given-name"
              placeholder="Sam"
            />
          </div>
        </div>
      )}

      <div>
        <label className="label" htmlFor="email">Email</label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input
            id="email"
            name="email"
            type="email"
            className="input pl-10"
            required
            autoComplete="email"
            placeholder="you@example.com"
          />
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label className="label mb-0" htmlFor="password">Password</label>
          {mode === "login" && (
            <Link
              href="/forgot-password"
              className="font-mono text-[11px] font-bold text-leaf-700 underline-offset-2 hover:underline"
            >
              Reset password
            </Link>
          )}
        </div>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input
            id="password"
            name="password"
            type={showPw ? "text" : "password"}
            className="input pl-10 pr-11"
            required
            minLength={8}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            placeholder={mode === "signup" ? "8+ characters, letters and a number" : "••••••••"}
          />
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            aria-label={showPw ? "Hide password" : "Show password"}
            className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-lg text-ink-soft transition hover:bg-paper-2 hover:text-ink"
          >
            {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {mode === "signup" && (
        <div className={guest ? "" : "grid gap-3 sm:grid-cols-2"}>
          {!guest && (
            <div>
              <label className="label" htmlFor="zip">ZIP code</label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
                <input
                  id="zip"
                  name="zip"
                  className="input pl-10 font-mono tracking-[0.18em] tabular-nums"
                  inputMode="numeric"
                  pattern="\d{5}"
                  placeholder="60614"
                />
              </div>
            </div>
          )}
          <div>
            <label className="label" htmlFor="invite">Household invite (optional)</label>
            <div className="relative">
              <Ticket className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
              <input
                id="invite"
                value={invite}
                onChange={(e) => setInvite(e.target.value.toUpperCase())}
                className="input pl-10 font-mono uppercase tracking-widest"
                placeholder="ABC123"
              />
            </div>
          </div>
        </div>
      )}

      <button className={mode === "signup" ? "btn-accent btn-lg mt-2 w-full" : "btn-primary btn-lg mt-2 w-full"} disabled={busy}>
        {busy ? <Spinner /> : null}
        <span>{mode === "signup" ? "Create my account" : "Sign in"}</span>
        {!busy && <ArrowRight className="h-4 w-4" />}
      </button>

      <div className="perf-divider mt-5 pt-4">
        {mode === "signup" ? (
          <p className="text-center text-xs leading-relaxed text-ink-soft">
            By creating an account you agree to the{" "}
            <Link href="/terms" className="font-semibold text-ink underline underline-offset-2">Terms of Service</Link>{" "}
            and{" "}
            <Link href="/privacy" className="font-semibold text-ink underline underline-offset-2">Privacy Policy</Link>.
          </p>
        ) : (
          <div className="space-y-2.5 text-center">
            <p className="text-xs leading-relaxed text-ink-soft" data-testid="login-recovery">
              <Link className="font-semibold text-leaf-700 underline underline-offset-2" href="/forgot-password">
                Forgot your password?
              </Link>{" "}
              We&apos;ll email you a reset link, or{" "}
              <a
                className="underline underline-offset-2 hover:text-ink"
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Help getting back into my account")}`}
              >
                write to us
              </a>.
            </p>
            <p className="font-mono text-[11px] text-ink-soft">
              <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy Policy</Link>
              {" · "}
              <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms of Service</Link>
            </p>
          </div>
        )}
      </div>
    </form>
  );
}