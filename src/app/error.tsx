"use client";
import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 text-center">
      <div className="text-5xl">🫠</div>
      <h1 className="mt-4 text-2xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-sm text-ink-soft">{error.message || "Unexpected error."}{error.digest ? ` (ref ${error.digest})` : ""}</p>
      <div className="mt-6 flex gap-2"><button className="btn-primary" onClick={reset}>Try again</button><a href="/app" className="btn-secondary">Go to app</a></div>
    </main>
  );
}
