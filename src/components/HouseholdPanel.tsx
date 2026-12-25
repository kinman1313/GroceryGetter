"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, RefreshCw, LogOut, Users, Receipt, Check, Ticket, UserPlus, ArrowUpRight, Gift, Share2 } from "lucide-react";
import type { Household, Trip } from "@/db/schema";
import type { ReferralSummary } from "@/lib/services/referrals";
import { api, ApiError, fmtMoney, timeAgo } from "@/lib/client";
import { Alert, Avatar, Spinner, Stamp, cn } from "./ui";
import { BrandMark } from "./Brand";

function gentleTick() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  try {
    navigator.vibrate?.(10);
  } catch {
    // Ignore unsupported mobile vibration environments.
  }
}

type Member = {
  userId: string;
  name: string;
  email: string;
  role: string;
  joinedAt: number;
  lastSeenAt: number | null;
  avatarUpdatedAt: number | null;
};

export function HouseholdPanel({
  household,
  members,
  trips,
  me,
  referral,
  appUrl,
}: {
  household: Household;
  members: Member[];
  trips: Trip[];
  me: string;
  referral: ReferralSummary;
  appUrl: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(household.name);
  const [code, setCode] = useState(household.inviteCode);
  const [join, setJoin] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [refCopied, setRefCopied] = useState(false);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof ApiError ? e.message : "Something went wrong" });
    } finally {
      setBusy(null);
    }
  };

  const baseUrl = appUrl.replace(/\/$/, "");
  const inviteUrl = `${baseUrl}/signup?invite=${code}`;
  const referralUrl = `${baseUrl}/signup?ref=${referral.code}`;

  async function copy() {
    await navigator.clipboard.writeText(`Join my GroceryGetter household "${name}": ${inviteUrl} (code ${code})`);
    gentleTick();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function copyReferral() {
    await navigator.clipboard.writeText(
      `Try GroceryGetter — it turns this week's local grocery ads into a 7-day meal plan. Use my link and we both get ${referral.monthsPerReferral} free months of Pro: ${referralUrl}`,
    );
    gentleTick();
    setRefCopied(true);
    setTimeout(() => setRefCopied(false), 2200);
  }

  async function shareReferral() {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Get ${referral.monthsPerReferral} free months of GroceryGetter Pro`,
          text: `Use my link to get ${referral.monthsPerReferral} free months of GroceryGetter Pro (no card needed) — and I'll get ${referral.monthsPerReferral} free months too:`,
          url: referralUrl,
        });
        return;
      } catch {
        // Fall back to clipboard if user cancels or share fails.
      }
    }
    await copyReferral();
  }

  const totalSavedCents = trips.reduce((acc, t) => acc + t.savingsCents, 0);

  return (
    <div className="fade-up space-y-6">
      {/* Shared Folio Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-dashed border-line pb-5">
        <div>
          <div className="inline-flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-citrus-600">
            <BrandMark size={20} className="p-[1px] ring-1" />
            <span>Shared Folio · Household Ledger</span>
          </div>
          <h1 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight">{household.name}</h1>
          <p className="mt-1 text-sm text-ink-soft">
            Everyone here shares one meal plan, one live shopping list, and one kitchen pantry.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <div className="rounded-xl border border-line-strong/80 bg-surface-2 px-3.5 py-2 text-right shadow-[var(--shadow-tactile-sm)]">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink-soft">Members</div>
            <div className="font-mono text-lg font-bold tabular-nums text-ink">{members.length}</div>
          </div>
          <div className="rounded-xl border border-line-strong/80 bg-surface-2 px-3.5 py-2 text-right shadow-[var(--shadow-tactile-sm)]">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-ink-soft">Logged Savings</div>
            <div className="font-mono text-lg font-bold tabular-nums text-leaf-700">{fmtMoney(totalSavedCents)}</div>
          </div>
        </div>
      </div>

      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      {/* Give 2 Months, Get 2 Months Free Pro Referral Card */}
      {referral.code && (
        <section className="card overflow-hidden border-2 border-leaf-600/75" id="refer-a-friend">
          <div className="wood-trim" aria-hidden />
          <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[1.35fr_1fr] lg:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="price-tag">
                  <Gift className="h-3.5 w-3.5" />
                  Give {referral.monthsPerReferral} Months · Get {referral.monthsPerReferral} Months
                </span>
                {refCopied && (
                  <Stamp tone="green" className="stamp-in py-0.5 text-[10px]">
                    Link copied ✓
                  </Stamp>
                )}
              </div>
              <h2 className="mt-2.5 font-display text-2xl font-extrabold tracking-tight">
                Invite a friend, both get {referral.monthsPerReferral} months of Pro free.
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                Share your personal referral link below. Your friend gets their own separate account with{" "}
                <b className="text-ink">{referral.monthsPerReferral} full months ({referral.daysPerReferral} days) of Pro free</b>{" "}
                (no card needed), and you automatically get <b className="text-ink">{referral.monthsPerReferral} free months</b> added to your account — up to{" "}
                {referral.maxReferrals * referral.monthsPerReferral} months free.
              </p>

              <div className="ticket-edge mt-4 flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center">
                <code className="min-w-0 flex-1 truncate rounded-lg border border-line-strong/70 bg-surface px-3 py-2.5 font-mono text-xs font-bold text-ink">
                  {referralUrl}
                </code>
                <div className="flex shrink-0 gap-2">
                  <button type="button" className="btn-accent btn-sm flex-1 sm:flex-none" onClick={copyReferral}>
                    {refCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {refCopied ? "Copied" : "Copy link"}
                  </button>
                  <button type="button" className="btn-secondary btn-sm" onClick={shareReferral} title="Share referral link">
                    <Share2 className="h-3.5 w-3.5" />Share
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-dashed border-line-strong bg-surface-2/85 p-4">
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl border border-line bg-surface p-3">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">Friends Joined</div>
                  <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-ink">
                    {referral.count}
                    <span className="text-xs font-normal text-ink-soft"> / {referral.maxReferrals}</span>
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-surface p-3">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-soft">Free Pro Earned</div>
                  <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-leaf-700">
                    {referral.totalMonthsEarned} mo
                  </div>
                </div>
              </div>

              {referral.recent.length > 0 ? (
                <ul className="mt-3.5 divide-y divide-dashed divide-line text-xs">
                  {referral.recent.slice(0, 4).map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                      <span className="truncate font-semibold text-ink">{r.referredName}</span>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-leaf-700 tabular-nums">
                        +{referral.monthsPerReferral} mo {r.rewardMode === "stripe_credit" ? "credit" : "Pro"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3.5 text-center font-mono text-[11px] leading-relaxed text-ink-soft">
                  No referrals yet. Note: this link gives friends their own account — use the Household invite pass below for family sharing your list.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Household Roster Card */}
        <section className="card flex flex-col overflow-hidden">
          <div className="wood-trim" aria-hidden />
          <div className="flex flex-1 flex-col p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-dashed border-line pb-3">
              <h2 className="flex items-center gap-2 font-display text-xl font-bold">
                <Users className="h-4 w-4 text-leaf-700" />Household roster
              </h2>
              <span className="badge-green tabular-nums">{members.length} active</span>
            </div>

            <form
              className="mt-4 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                run("rename", async () => {
                  await api("/api/household/rename", { method: "POST", json: { name } });
                  setMsg({ tone: "success", text: "Household renamed" });
                  router.refresh();
                });
              }}
            >
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={60}
                aria-label="Household name"
              />
              <button
                type="submit"
                className="btn-secondary shrink-0"
                disabled={busy === "rename" || name.trim() === household.name || !name.trim()}
              >
                {busy === "rename" ? <Spinner /> : "Rename"}
              </button>
            </form>

            <ul className="mt-5 flex-1 divide-y divide-dashed divide-line text-sm">
              {members.map((m) => (
                <li key={m.userId} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      name={m.name}
                      src={m.avatarUpdatedAt ? `/api/avatar/${m.userId}?v=${m.avatarUpdatedAt}` : null}
                      size={38}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <span className="truncate">{m.name}</span>
                        {m.userId === me && <span className="badge-gray text-[10px]">You</span>}
                      </div>
                      <div className="truncate font-mono text-[11px] text-ink-soft">{m.email}</div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono text-[11px] text-ink-soft">
                    <div className={cn("font-bold uppercase tracking-wider", m.role === "owner" ? "text-citrus-600" : "text-ink-soft")}>
                      {m.role}
                    </div>
                    <div className="mt-0.5">seen {timeAgo(m.lastSeenAt)}</div>
                  </div>
                </li>
              ))}
            </ul>

            {members.length > 1 && (
              <div className="mt-4 border-t border-dashed border-line pt-4">
                <button
                  type="button"
                  className="btn-ghost btn-sm text-tomato-600 hover:bg-tomato-100/60 hover:text-tomato-600"
                  disabled={busy === "leave"}
                  onClick={() => {
                    if (confirm("Leave this household? You'll get a fresh empty one.")) {
                      run("leave", async () => {
                        await api("/api/household/leave", { method: "POST" });
                        router.refresh();
                      });
                    }
                  }}
                >
                  <LogOut className="h-4 w-4" />Leave household
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Tear-Off Invite Ticket Card */}
        <section className="card overflow-hidden">
          <div className="wood-trim" aria-hidden />
          <div className="p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-dashed border-line pb-3">
              <h2 className="flex items-center gap-2 font-display text-xl font-bold">
                <Ticket className="h-4 w-4 text-citrus-600" />Household invite pass
              </h2>
              {copied && (
                <span className="stamp stamp-in border-leaf-600 bg-leaf-50 py-0.5 text-[10px] text-leaf-900">
                  Copied!
                </span>
              )}
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-soft">
              Share this code or link. Your partner or roommates join this household on signup, or from here if they already have an account.
            </p>

            {/* Ticket Code Stage */}
            <div className="ticket-edge mt-4 p-4">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                <span>Admit One · Shared Ledger</span>
                <span>Live Sync</span>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                <code className="flex-1 rounded-xl border border-line-strong/80 bg-surface px-4 py-3 text-center font-mono text-2xl font-extrabold tracking-[0.28em] text-ink shadow-inner">
                  {code}
                </code>
                <button type="button" className="btn-accent shrink-0" onClick={copy}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copied" : "Copy invite"}
                </button>
              </div>
              <button
                type="button"
                className="btn-ghost btn-sm mt-2.5 -ml-2 text-xs"
                disabled={busy === "rotate"}
                onClick={() =>
                  run("rotate", async () => {
                    const r = await api<{ inviteCode: string }>("/api/household/invite", { method: "POST" });
                    setCode(r.inviteCode);
                    setMsg({ tone: "success", text: "New invite code generated. The previous code is now inactive." });
                  })
                }
              >
                <RefreshCw className={cn("h-3.5 w-3.5", busy === "rotate" && "animate-spin")} />
                Generate a new code (old one stops working)
              </button>
            </div>

            {/* Perforated Join Section */}
            <div className="perf-divider mt-6 pt-5">
              <h3 className="flex items-center gap-1.5 font-display text-base font-bold">
                <UserPlus className="h-4 w-4 text-leaf-700" />Have a code? Join another household
              </h3>
              <form
                className="mt-2.5 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  run("join", async () => {
                    const r = await api<{ household: { name: string } }>("/api/household/join", {
                      method: "POST",
                      json: { code: join.trim() },
                    });
                    setMsg({ tone: "success", text: `Joined ${r.household.name}` });
                    setJoin("");
                    router.refresh();
                  });
                }}
              >
                <input
                  className="input font-mono uppercase tracking-widest"
                  placeholder="ABC123"
                  value={join}
                  onChange={(e) => setJoin(e.target.value.toUpperCase())}
                  maxLength={12}
                  aria-label="Household invite code"
                />
                <button type="submit" className="btn-secondary shrink-0" disabled={busy === "join" || join.trim().length < 4}>
                  {busy === "join" ? <Spinner /> : "Join"}
                </button>
              </form>
              <p className="mt-2 text-xs text-ink-soft">Joining moves you out of your current household.</p>
            </div>
          </div>
        </section>
      </div>

      {/* Past Trips Register Log */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-dashed border-line bg-surface-2/80 px-5 py-3.5">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold">
            <Receipt className="h-4 w-4 text-leaf-700" />Past trips
          </h2>
          <span className="font-mono text-xs font-bold tabular-nums text-ink-soft">
            {trips.length} {trips.length === 1 ? "trip" : "trips"} logged
          </span>
        </div>

        {trips.length ? (
          <ul className="divide-y divide-dashed divide-line text-sm">
            {trips.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-surface-2/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-bold tabular-nums text-ink">{fmtMoney(t.totalCents)}</span>
                    <span className="badge-green tabular-nums">Saved {fmtMoney(t.savingsCents)}</span>
                    {t.storeNames.length > 0 && (
                      <span className="text-xs font-semibold text-ink-soft">
                        {t.storeNames.slice(0, 2).join(" & ")}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-ink-soft">
                    {new Date(t.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    {" · "}
                    {t.itemCount} {t.itemCount === 1 ? "item" : "items"}
                  </div>
                </div>
                <Link href={`/share/${t.shareSlug}?mine=1`} className="btn-secondary btn-sm">
                  Share card
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="ledger-grid p-8 text-center">
            <div className="ticket-edge mx-auto max-w-md space-y-1.5 p-5">
              <div className="font-mono text-[11px] font-bold uppercase tracking-widest text-citrus-600">
                Register Ready
              </div>
              <p className="text-sm text-ink-soft">
                No trips yet. Finish a shopping list to log your first trip and unlock your Receipt Flex card.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}