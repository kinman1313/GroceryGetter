import Link from "next/link";
import { PasswordResetForm } from "@/components/PasswordResetForm";
import { Brand } from "@/components/Brand";

export const metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <Brand />
      <h1 className="mt-8 text-2xl font-bold">Forgot your password?</h1>
      <p className="mt-1 text-sm text-ink-soft">Enter your email and we&apos;ll send a link to choose a new one.</p>
      <div className="card mt-6 p-6"><PasswordResetForm mode="request" /></div>
      <p className="mt-6 text-center text-sm text-ink-soft">Remembered it? <Link className="font-semibold text-leaf-700" href="/login">Sign in</Link></p>
    </main>
  );
}
