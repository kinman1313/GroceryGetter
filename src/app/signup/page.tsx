import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { Brand } from "@/components/Brand";

export const metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <Brand />
      <h1 className="mt-8 text-2xl font-bold">Beat the grocery bill this week</h1>
      <p className="mt-1 text-sm text-ink-soft">Free forever for deals. Upgrade for the AI meal plan any time.</p>
      <div className="card mt-6 p-6"><Suspense><AuthForm mode="signup" /></Suspense></div>
      <p className="mt-4 text-center text-xs text-ink-soft">By creating an account you agree to the <Link className="underline" href="/terms">Terms</Link> and <Link className="underline" href="/privacy">Privacy Policy</Link>.</p>
      <p className="mt-6 text-center text-sm text-ink-soft">Already have an account? <Link className="font-semibold text-leaf-700" href="/login">Sign in</Link></p>
    </main>
  );
}
