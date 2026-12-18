import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { Brand } from "@/components/Brand";
import { PRO_TRIAL_DAYS } from "@/lib/auth/access";
import { PRO_PRICE_CENTS } from "@/lib/pricing";
import { getViewer } from "@/lib/auth";

export const metadata = { title: "Create account" };

export default async function SignupPage() {
  const v = await getViewer();
  const guest = Boolean(v?.isGuest);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <Brand />
      <h1 className="mt-8 text-2xl font-bold">{guest ? "Save your plan" : "Beat the grocery bill this week"}</h1>
      <p className="mt-1 text-sm text-ink-soft" data-testid="signup-lede">{guest ? "Create your account and your pantry, meal plan and shopping list come with you." : "Deals and your shared list are free forever."}</p>
      <p className="mt-2 rounded-lg bg-leaf-50 px-3 py-2 text-sm text-leaf-900" data-testid="signup-trial-note"><b>Pro is free for {PRO_TRIAL_DAYS} days</b>, no card needed. After {PRO_TRIAL_DAYS} days you move to the free plan unless you subscribe (${PRO_PRICE_CENTS / 100}/mo). Nothing is charged otherwise.</p>
      <div className="card mt-6 p-6"><Suspense><AuthForm mode="signup" guest={guest} /></Suspense></div>
      <p className="mt-6 text-center text-sm text-ink-soft">Already have an account? <Link className="font-semibold text-leaf-700" href="/login">Sign in</Link></p>
    </main>
  );
}
