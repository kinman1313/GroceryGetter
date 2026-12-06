import Link from "next/link";
import { Brand } from "@/components/Brand";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-4 text-center">
      <Brand />
      <div className="mt-8 text-6xl">🛒</div>
      <h1 className="mt-4 text-2xl font-bold">That aisle doesn&apos;t exist</h1>
      <p className="mt-2 text-sm text-ink-soft">The page you&apos;re looking for was moved, expired or never existed. Share cards can also be made private by their owner.</p>
      <Link href="/" className="btn-primary mt-6">Back home</Link>
    </main>
  );
}
