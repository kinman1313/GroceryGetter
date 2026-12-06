import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "@/components/AuthForm";
import { Brand } from "@/components/Brand";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <Brand />
      <h1 className="mt-8 text-2xl font-bold">Welcome back</h1>
      <p className="mt-1 text-sm text-ink-soft">This week&apos;s circulars are already scanned.</p>
      <div className="card mt-6 p-6"><Suspense><AuthForm mode="login" /></Suspense></div>
      <p className="mt-6 text-center text-sm text-ink-soft">New here? <Link className="font-semibold text-leaf-700" href="/signup">Create an account</Link></p>
    </main>
  );
}
