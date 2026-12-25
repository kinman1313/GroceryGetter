import Link from "next/link";
import { Suspense } from "react";
import { CheckCircle2, Gift, Sparkles } from "lucide-react";
import { AuthForm } from "@/components/AuthForm";
import { BrandCrest } from "@/components/Brand";
import { PRO_REFERRAL_DAYS, PRO_REFERRAL_MONTHS, PRO_TRIAL_DAYS } from "@/lib/auth/access";
import { PRO_PRICE_CENTS } from "@/lib/pricing";
import { getViewer } from "@/lib/auth";
import { findReferrerByCode } from "@/lib/services/referrals";

export const metadata = { title: "Create account" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const [v, sp] = await Promise.all([getViewer(), searchParams]);
  const guest = Boolean(v?.isGuest);
  const referrer = sp.ref ? await findReferrerByCode(sp.ref) : null;
  const referrerFirst = referrer?.name.split(" ")[0] ?? null;

  return (
    <main className="ledger-grid relative flex min-h-dvh flex-col items-center justify-center px-4 py-10 sm:px-6">
      <div className="fade-up w-full max-w-[470px]">
        <div className="flex justify-center">
          <BrandCrest subtitle={guest ? "Save Your Weekly Plan & Pantry" : "The Inflation Buster · Est. Your Kitchen"} />
        </div>

        <div className="card mt-7 overflow-hidden">
          <div className="wood-trim" aria-hidden />

          <div className="border-b border-dashed border-line bg-surface-2/80 px-6 py-5 sm:px-7">
            <div className="flex items-center justify-between gap-2">
              {referrer ? (
                <span className="price-tag">
                  <Gift className="h-3 w-3" />{PRO_REFERRAL_MONTHS} Months Free Pro
                </span>
              ) : (
                <span className="badge-amber">
                  <Sparkles className="h-3 w-3" />{PRO_TRIAL_DAYS}-Day Pro Trial
                </span>
              )}
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-leaf-700">
                No card needed
              </span>
            </div>

            <h1 className="mt-2.5 font-display text-3xl font-extrabold tracking-tight">
              {guest ? "Save your plan" : "Beat the grocery bill this week"}
            </h1>
            <p className="mt-1 text-sm text-ink-soft" data-testid="signup-lede">
              {guest
                ? "Create your account and your pantry, meal plan and shopping list come with you."
                : "Deals and your shared list are free forever."}
            </p>

            {referrer ? (
              <div
                className="ticket-edge mt-4 flex items-start gap-2.5 border-citrus-600/50 bg-citrus-100/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink"
                data-testid="signup-trial-note"
              >
                <Gift className="mt-0.5 h-4 w-4 shrink-0 text-citrus-600" />
                <p>
                  <b>{referrerFirst} invited you!</b> You&apos;ll start with <b>{PRO_REFERRAL_MONTHS} full months ({PRO_REFERRAL_DAYS} days) of Pro free</b>, no card needed — and {referrerFirst} gets {PRO_REFERRAL_MONTHS} free months too. After that you move to the free plan unless you subscribe (${PRO_PRICE_CENTS / 100}/mo).
                </p>
              </div>
            ) : (
              <div
                className="ticket-edge mt-4 flex items-start gap-2.5 bg-leaf-50/75 px-3.5 py-2.5 text-xs leading-relaxed text-leaf-900"
                data-testid="signup-trial-note"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-leaf-700" />
                <p>
                  <b>Pro is free for {PRO_TRIAL_DAYS} days</b>, no card needed. After {PRO_TRIAL_DAYS} days you move to the free plan unless you subscribe (${PRO_PRICE_CENTS / 100}/mo). Nothing is charged otherwise.
                </p>
              </div>
            )}
          </div>

          <div className="p-6 sm:p-7">
            <Suspense>
              <AuthForm mode="signup" guest={guest} referralCode={referrer?.referralCode ?? null} />
            </Suspense>
          </div>
        </div>

        <p className="mt-6 text-center text-sm text-ink-soft">
          Already have an account?{" "}
          <Link className="font-bold text-leaf-700 underline underline-offset-4 hover:text-leaf-900" href="/login">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}