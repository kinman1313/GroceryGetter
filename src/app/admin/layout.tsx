import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { Brand } from "@/components/Brand";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const v = await getViewer();
  if (!v) redirect("/login?next=/admin");
  if (!v.isAdmin) redirect("/app");
  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 sm:px-6"><div className="flex items-center gap-4"><Brand href="/admin" /><span className="badge-amber">Admin</span></div><Link href="/app" className="btn-ghost btn-sm">Back to app</Link></header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
