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

export function AppShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: {
    name: string;
    email: string;
    avatarUrl: string | null;
    isPro: boolean;
    trialDaysLeft: number | null;
    isAdmin: boolean;
    isGuest?: boolean;
    city: string | null;
    zip: string | null;
  };
}) {
  const path = usePathname();
  const router = useRouter();
  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }
  const guest = Boolean(user.isGuest);
  // Receipts and household need an account; guests see them as locked pages, not nav entries.
  const base = guest ? NAV.filter((n) => !["/app/receipts", "/app/household"].includes(n.href)) : NAV;
  const items = user.isAdmin ? [...base, { href: "/admin", label: "Admin", icon: Shield }] : base;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[252px_1fr]">
      {/* Desktop Ledger Rail */}
      <aside className="hidden border-r-2 border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="wood-trim shrink-0" aria-hidden />
        <div className="flex items-center justify-between border-b border-dashed border-line px-5 py-4">
          <Brand href="/app" tagline />
          <ThemeToggle className="-mr-2" />
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Main navigation">
          {items.map((n) => {
            const active = n.href === "/app" ? path === "/app" : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[42px] items-center gap-3 rounded-xl border px-3 py-2 text-sm font-semibold transition",
                  active
                    ? "border-leaf-600/35 bg-leaf-50 text-leaf-900 shadow-[0_2px_0_rgb(20_34_24/0.1)]"
                    : "border-transparent text-ink-soft hover:border-line hover:bg-paper-2/70 hover:text-ink",
                )}
              >
                <n.icon className={cn("h-4 w-4 shrink-0", active ? "text-leaf-700" : "text-ink-soft")} />
                <span>{n.label}</span>
                {"pro" in n && n.pro && !user.isPro && (
                  <span className="ml-auto inline-flex items-center gap-0.5 rounded border border-citrus-600/30 bg-citrus-100 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-citrus-600">
                    <Sparkles className="h-2.5 w-2.5" />Pro
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t-2 border-dashed border-line bg-surface-2/75 p-4">
          {guest && (
            <Link href="/signup" className="btn-accent mb-3 w-full">
              <Sparkles className="h-4 w-4" />Create free account
            </Link>
          )}
          {!user.isPro && !guest && (
            <Link href="/pricing" className="btn-accent mb-3 w-full">
              <Sparkles className="h-4 w-4" />Upgrade to Pro · $5/mo
            </Link>
          )}
          {user.trialDaysLeft != null && (
            <Link
              href="/pricing"
              data-testid="trial-badge"
              className="mb-3 block rounded-xl border-2 border-dashed border-citrus-600/45 bg-citrus-100/55 px-3 py-2.5 text-xs text-ink transition hover:bg-citrus-100"
            >
              <div className="flex items-center justify-between gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wide text-citrus-600">
                <span className="inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" />Pro free trial</span>
                <span className="tabular-nums">{user.trialDaysLeft}d left</span>
              </div>
              <div className="mt-1 text-ink-soft">
                {user.trialDaysLeft} day{user.trialDaysLeft === 1 ? "" : "s"} left · keep Pro for $5/mo
              </div>
            </Link>
          )}
          {guest ? (
            <div className="rounded-lg border border-dashed border-line-strong/80 bg-surface px-2.5 py-2 text-xs text-ink-soft">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-citrus-600">Day Pass · Unsaved</div>
              <div className="mt-0.5 font-semibold text-ink">Trying GroceryGetter</div>
              <div className="mt-0.5 font-mono text-[11px]">
                {user.city ? `${user.city} · ` : ""}{user.zip ?? "no ZIP yet"} · not saved yet
              </div>
            </div>
          ) : (
            <Link
              href="/app/settings"
              className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-paper-2"
              title="Edit your profile"
            >
              <Avatar name={user.name} src={user.avatarUrl} size={36} />
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">{user.name}</div>
                <div className="truncate font-mono text-[11px] text-ink-soft">
                  {user.city ? `${user.city} · ` : ""}{user.zip ?? "no ZIP yet"}
                </div>
              </div>
            </Link>
          )}
          {guest ? (
            <Link href="/login" className="btn-ghost btn-sm mt-2 -ml-2 px-2 text-xs">
              I already have an account
            </Link>
          ) : (
            <button onClick={logout} className="btn-ghost btn-sm mt-2 -ml-2 px-2 text-xs">
              <LogOut className="h-3.5 w-3.5" />Sign out
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-dvh flex-col">
        {/* Desktop subtle wood-panel top trim */}
        <div className="wood-trim hidden lg:block" aria-hidden />
        {guest && <GuestBanner />}

        {/* Mobile Header */}
        <header className="sticky top-0 z-30 border-b border-line-strong/70 bg-surface/95 backdrop-blur lg:hidden">
          <div className="wood-trim" aria-hidden />
          <div className="flex items-center justify-between px-4 py-2.5">
            <Brand href="/app" size={32} />
            <div className="flex items-center gap-1.5">
              <ThemeToggle />
              {guest && (
                <Link href="/signup" className="btn-accent btn-sm">
                  <Sparkles className="h-3.5 w-3.5" />Sign up
                </Link>
              )}
              {!user.isPro && !guest && (
                <Link href="/pricing" className="btn-accent btn-sm">
                  <Sparkles className="h-3.5 w-3.5" />Pro
                </Link>
              )}
              {user.trialDaysLeft != null && (
                <Link
                  href="/pricing"
                  className="whitespace-nowrap rounded-md border border-dashed border-citrus-600/45 bg-citrus-100 px-2 py-1 font-mono text-[11px] font-bold tabular-nums text-citrus-600"
                  title="Days left in your free Pro trial"
                >
                  Trial · {user.trialDaysLeft}d
                </Link>
              )}
              {!guest && (
                <Link href="/app/settings" aria-label="Your profile" className="rounded-full p-0.5">
                  <Avatar name={user.name} src={user.avatarUrl} size={32} />
                </Link>
              )}
              {!guest && (
                <button onClick={logout} className="btn-ghost btn-sm h-9 w-9 px-0" aria-label="Sign out">
                  <LogOut className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 pb-28 sm:px-6 lg:px-10 lg:pb-12">
          {children}
          <footer className="mt-12 border-t border-dashed border-line pt-5 text-center font-mono text-[11px] text-ink-soft">
            <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">Privacy Policy</Link>
            {" · "}
            <Link href="/terms" className="underline underline-offset-2 hover:text-ink">Terms of Service</Link>
          </footer>
        </main>

        {!guest && !path.startsWith("/app/receipts") && (
          <ReceiptScanner variant="fab" className="fixed bottom-[82px] right-4 z-30 lg:hidden" />
        )}

        {/* Mobile Aisle Dock */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t-2 border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          {NAV.slice(0, 5).map((n) => {
            const active = n.href === "/app" ? path === "/app" : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-bold transition",
                  active ? "text-leaf-700" : "text-ink-soft hover:text-ink",
                )}
              >
                {active && <span className="absolute inset-x-3 top-0 h-[3px] rounded-b-full bg-leaf-600" aria-hidden />}
                <n.icon className="h-5 w-5" />
                <span>{n.label.split(" ")[0]}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}