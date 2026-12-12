import Link from "next/link";
import { PasswordResetForm } from "@/components/PasswordResetForm";
import { Brand } from "@/components/Brand";

export const metadata = { title: "Choose a new password", referrer: "no-referrer", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <Brand />
      <h1 className="mt-8 text-2xl font-bold">Choose a new password</h1>
      {token ? (
        <div className="card mt-6 p-6"><PasswordResetForm mode="reset" token={token} /></div>
      ) : (
        <p className="mt-4 text-sm text-ink-soft">This page needs the link from your reset email. <Link className="font-semibold text-leaf-700 underline" href="/forgot-password">Request a new link</Link>.</p>
      )}
    </main>
  );
}
