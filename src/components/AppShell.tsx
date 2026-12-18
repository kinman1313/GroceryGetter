"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Tag, CalendarDays, ListChecks, Package, Users, Settings, Shield, LogOut, Sparkles, Camera } from "lucide-react";
import { Brand } from "./Brand";
import { Avatar, cn } from "./ui";
import { ThemeToggle } from "./Theme";
import { api } from "@/lib/client";
import { ReceiptScanner } from "./ReceiptScanner";
import { GuestBanner } from "./GuestPrompts";

const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/deals", label: "Deals", icon: Tag },
  { href: "/app/plan", label: "Meal plan", icon: CalendarDays, pro: true },
  { href: "/app/list", label: "Shopping list", icon: ListChecks },
  { href: "/app/pantry", label: "Pantry", icon: Package },
  { href: "/app/receipts", label: "Receipts", icon: Camera },
  { href: "/app/household", label: "Household", icon: Users },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children, user }: { children: React.ReactNode; user: { name: string; email: string; avatarUrl: string | null; isPro: boolean; trialDaysLeft: number | null; isAdmin: boolean; isGuest?: boolean; city: string | null; zip: string | null } }) {
  const path = usePathname();
  const router = useRouter();
  async function logout() { await api("/api/auth/logout", { method: "POST" }); router.push("/"); router.refresh(); }
  const guest = Boolean(user.isGuest);
  // Receipts and household need an account; guests see them as locked pages, not nav entries.
  const base = guest ? NAV.filter((n) => !["/app/receipts", "/app/household"].includes(n.href)) : NAV;
  const items = user.isAdmin ? [...base, { href: "/admin", label: "Admin", icon: Shield }] : base;
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="hidden border-r border-line bg-surface lg:flex lg:flex-col">
        <div className="flex items-center justify-between px-5 py-5"><Brand href="/app" /><ThemeToggle className="-mr-2" /></div>
        <nav className="flex-1 space-y-0.5 px-3">
          {items.map((n) => { const active = n.href === "/app" ? path === "/app" : path.startsWith(n.href); return (
            <Link key={n.href} href={n.href} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition", active ? "bg-leaf-50 text-leaf-900" : "text-ink-soft hover:bg-paper-2 hover:text-ink")}>
              <n.icon className="h-4 w-4" />{n.label}{"pro" in n && n.pro && !user.isPro && <Sparkles className="ml-auto h-3.5 w-3.5 text-citrus-600" />}
            </Link>); })}
        </nav>
        <div className="border-t border-line p-4">
          {guest && <Link href="/signup" className="btn-primary mb-3 w-full"><Sparkles className="h-4 w-4" />Create free account</Link>}
          {!user.isPro && !guest && <Link href="/pricing" className="btn-primary mb-3 w-full"><Sparkles className="h-4 w-4" />Upgrade to Pro · $5/mo</Link>}
          {user.trialDaysLeft != null && (
            <Link href="/pricing" data-testid="trial-badge" className="mb-3 block rounded-xl border border-leaf-500/40 bg-leaf-50 px-3 py-2 text-xs text-leaf-900 hover:bg-leaf-100">
              <div className="flex items-center gap-1.5 font-semibold"><Sparkles className="h-3.5 w-3.5 text-citrus-600" />Pro free trial</div>
              <div className="mt-0.5 text-ink-soft">{user.trialDaysLeft} day{user.trialDaysLeft === 1 ? "" : "s"} left · keep Pro for $5/mo</div>
            </Link>
          )}
          {guest ? (
            <div className="px-1 text-xs text-ink-soft">
              <div className="font-semibold text-ink">Trying GroceryGetter</div>
              <div className="mt-0.5">{user.city ? `${user.city} · ` : ""}{user.zip ?? "no ZIP yet"} · not saved yet</div>
            </div>
          ) : (
            <Link href="/app/settings" className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-paper-2" title="Edit your profile">
              <Avatar name={user.name} src={user.avatarUrl} size={36} />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{user.name}</div>
                <div className="truncate text-xs text-ink-soft">{user.city ? `${user.city} · ` : ""}{user.zip ?? "no ZIP yet"}</div>
              </div>
            </Link>
          )}
          {guest ? <Link href="/login" className="btn-ghost mt-2 -ml-2 px-2 py-1 text-xs">I already have an account</Link> : <button onClick={logout} className="btn-ghost mt-2 -ml-2 px-2 py-1 text-xs"><LogOut className="h-3.5 w-3.5" />Sign out</button>}
        </div>
      </aside>
      <div className="flex min-h-dvh flex-col">
        {guest && <GuestBanner />}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
          <Brand href="/app" />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            {guest && <Link href="/signup" className="btn-primary btn-sm"><Sparkles className="h-3.5 w-3.5" />Sign up</Link>}
            {!user.isPro && !guest && <Link href="/pricing" className="btn-primary btn-sm"><Sparkles className="h-3.5 w-3.5" />Pro</Link>}
            {user.trialDaysLeft != null && <Link href="/pricing" className="whitespace-nowrap rounded-full bg-leaf-50 px-2 py-1 text-[11px] font-semibold text-leaf-900" title="Days left in your free Pro trial">Pro trial · {user.trialDaysLeft}d</Link>}
            {!guest && <Link href="/app/settings" aria-label="Your profile"><Avatar name={user.name} src={user.avatarUrl} size={30} /></Link>}
            {!guest && <button onClick={logout} className="btn-ghost btn-sm" aria-label="Sign out"><LogOut className="h-4 w-4" /></button>}
          </div>
        </header>
        <main className="flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-10 lg:pb-10">
          {children}
          <footer className="mt-10 text-center text-xs text-ink-soft"><Link href="/privacy" className="underline">Privacy Policy</Link> · <Link href="/terms" className="underline">Terms of Service</Link></footer>
        </main>
        {!guest && !path.startsWith("/app/receipts") && <ReceiptScanner variant="fab" className="fixed bottom-[76px] right-4 z-30 lg:hidden" />}
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface/95 backdrop-blur lg:hidden">
          {NAV.slice(0, 5).map((n) => { const active = n.href === "/app" ? path === "/app" : path.startsWith(n.href); return (
            <Link key={n.href} href={n.href} className={cn("flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold", active ? "text-leaf-700" : "text-ink-soft")}><n.icon className="h-5 w-5" />{n.label.split(" ")[0]}</Link>); })}
        </nav>
      </div>
    </div>
  );
}
