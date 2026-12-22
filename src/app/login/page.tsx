import Link from "next/link";
import { Suspense } from "react";
import { Tag, CalendarDays, Receipt } from "lucide-react";
import { AuthForm } from "@/components/AuthForm";
import { BrandCrest } from "@/components/Brand";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="ledger-grid relative flex min-h-dvh flex-col items-center justify-center px-4 py-10 sm:px-6">
      <div className="fade-up w-full max-w-[440px]">
        <div className="flex justify-center">
          <BrandCrest />
        </div>

        <div className="card mt-7 overflow-hidden">
          <div className="wood-trim" aria-hidden />
          <div className="border-b border-dashed border-line bg-surface-2/75 px-6 py-5 text-center sm:px-7">
            <span className="badge-green">Member Ledger</span>
            <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight">Welcome back</h1>
            <p className="mt-1 text-sm text-ink-soft">This week&apos;s circulars are already scanned.</p>
          </div>

          <div className="p-6 sm:p-7">
            <Suspense>
              <AuthForm mode="login" />
            </Suspense>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 font-mono text-[11px] text-ink-soft">
          <span className="inline-flex items-center gap-1.5"><Tag className="h-3.5 w-3.5 text-leaf-700" />Live circulars</span>
          <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5 text-leaf-700" />7-day solver</span>
          <span className="inline-flex items-center gap-1.5"><Receipt className="h-3.5 w-3.5 text-leaf-700" />Receipt proof</span>
        </div>

        <p className="mt-6 text-center text-sm text-ink-soft">
          New here?{" "}
          <Link className="font-bold text-leaf-700 underline underline-offset-4 hover:text-leaf-900" href="/signup">
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}