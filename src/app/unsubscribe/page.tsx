import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck, MailX } from "lucide-react";
import { BrandCrest } from "@/components/Brand";
import { UnsubscribeControl } from "@/components/UnsubscribeControl";
import { verifyDigestUnsubscribeToken } from "@/lib/services/weekly-digest";

export const metadata: Metadata = {
  title: "Email preferences",
  robots: { index: false, follow: false },
};

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; token?: string }>;
}) {
  const sp = await searchParams;
  const validUserId = sp.token ? verifyDigestUnsubscribeToken(sp.token) : null;
  const isUnsubscribed = sp.status === "unsubscribed" && Boolean(validUserId);

  return (
    <main className="ledger-grid flex min-h-dvh flex-col items-center justify-center px-4 py-12 sm:px-6">
      <div className="fade-up w-full max-w-md">
        <div className="flex justify-center">
          <BrandCrest subtitle="Weekly Circular Ledger · Email Preferences" />
        </div>

        <div className="card mt-7 overflow-hidden">
          <div className="wood-trim" aria-hidden />
          <div className="space-y-4 p-6 text-center sm:p-8">
            <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl border border-line-strong bg-surface-2 text-leaf-700">
              {isUnsubscribed ? <MailCheck className="h-6 w-6" /> : <MailX className="h-6 w-6 text-citrus-600" />}
            </div>

            <h1 className="font-display text-2xl font-extrabold tracking-tight">
              {isUnsubscribed ? "You're unsubscribed" : "Invalid unsubscribe link"}
            </h1>

            {isUnsubscribed && sp.token ? (
              <UnsubscribeControl token={sp.token} initialOptIn={false} />
            ) : (
              <p className="text-sm leading-relaxed text-ink-soft">
                That link isn&apos;t valid anymore. You can manage your Wednesday deals email anytime inside{" "}
                <Link href="/app/settings#notifications" className="font-semibold text-leaf-700 underline underline-offset-2">
                  Settings
                </Link>
                .
              </p>
            )}

            <div className="perf-divider pt-4">
              <div className="flex justify-center gap-3">
                <Link href="/app" className="btn-secondary btn-sm">Open GroceryGetter</Link>
                <Link href="/app/settings#notifications" className="btn-ghost btn-sm">Email settings</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}