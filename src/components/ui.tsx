"use client";
import { useEffect, type ReactNode } from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { Loader2, X } from "lucide-react";

export const cn = (...a: (string | false | null | undefined)[]) => twMerge(clsx(a));

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin", className)} aria-hidden />;
}

export function Card({
  children,
  className,
  as: Tag = "div",
  variant = "default",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article";
  variant?: "default" | "ledger" | "tinted";
}) {
  return (
    <Tag
      className={cn(
        variant === "ledger" ? "card-ledger p-5" : variant === "tinted" ? "rounded-2xl border border-line bg-surface-2 p-5 shadow-[var(--shadow-card)]" : "card p-5",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "green" | "amber" | "red" }) {
  const bar = tone === "green" ? "border-t-leaf-600" : tone === "amber" ? "border-t-citrus-400" : tone === "red" ? "border-t-tomato-600" : "border-t-line-strong";
  return (
    <div className={cn("card border-t-[3px] p-4", bar)}>
      <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-soft">{label}</div>
      <div
        className={cn(
          "mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums",
          tone === "green" && "text-leaf-700",
          tone === "amber" && "text-citrus-600",
          tone === "red" && "text-tomato-600",
        )}
      >
        {value}
      </div>
      {hint && <div className="mt-1.5 text-xs text-ink-soft">{hint}</div>}
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="ticket-edge flex flex-col items-center p-10 text-center">
      <div className="font-display text-xl font-bold">{title}</div>
      {body && <p className="mt-2 max-w-md text-sm text-ink-soft">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Alert({ tone = "info", children, className }: { tone?: "info" | "success" | "warn" | "error"; children: ReactNode; className?: string }) {
  const tones = {
    info: "border-line-strong/60 border-l-wood bg-paper-2/85 text-ink",
    success: "border-leaf-500/35 border-l-leaf-600 bg-leaf-50 text-leaf-900",
    warn: "border-citrus-600/30 border-l-citrus-400 bg-citrus-100/80 text-citrus-600",
    error: "border-tomato-600/30 border-l-tomato-600 bg-tomato-100/85 text-tomato-600",
  };
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-xl border border-l-4 px-4 py-3 text-sm font-medium", tones[tone], className)}>
      {children}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className={cn(
          "fade-up max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-line-strong bg-surface p-6 shadow-2xl sm:rounded-2xl",
          wide ? "sm:max-w-3xl" : "sm:max-w-lg",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-dashed border-line pb-3.5">
          <h2 className="font-display text-xl font-bold">{title}</h2>
          <button className="btn-ghost -mr-2 -mt-1 min-h-[40px] w-10 px-0" onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf-600",
        checked ? "border-leaf-700 bg-leaf-600 shadow-inner" : "border-line-strong bg-paper-2",
      )}
    >
      <span
        className={cn(
          "inline-block h-5 w-5 transform rounded-full border border-black/15 bg-surface shadow-sm transition",
          checked ? "translate-x-6" : "translate-x-0.5",
        )}
      />
    </button>
  );
}

export function Progress({ value, max, tone = "green" }: { value: number; max: number; tone?: "green" | "amber" | "red" }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div
      className="h-2.5 w-full overflow-hidden rounded-full border border-line bg-paper-2 p-[1px]"
      role="progressbar"
      aria-valuenow={value}
      aria-valuemax={max}
    >
      <div
        className={cn("h-full rounded-full transition-all", tone === "green" ? "bg-leaf-600" : tone === "amber" ? "bg-citrus-400" : "bg-tomato-600")}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/** Rubber-stamp status badge for PR 2 & PR 3 ledger workflows (e.g., RECONCILED, HARD CAP, RETIRED). */
export function Stamp({ children, tone = "green", className }: { children: ReactNode; tone?: "green" | "amber" | "red"; className?: string }) {
  const tones = {
    green: "border-leaf-600 text-leaf-700 bg-leaf-50/70",
    amber: "border-citrus-600 text-citrus-600 bg-citrus-100/70",
    red: "border-tomato-600 text-tomato-600 bg-tomato-100/70",
  };
  return <span className={cn("stamp", tones[tone], className)}>{children}</span>;
}

const AVATAR_TONES = [
  "bg-leaf-100 text-leaf-900",
  "bg-citrus-100 text-citrus-600",
  "bg-tomato-100 text-tomato-600",
  "bg-paper-2 text-ink",
];
export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
/** Profile photo, or initials on a colour picked from the name when there is no photo. */
export function Avatar({ name, src, size = 36, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const tone = AVATAR_TONES[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_TONES.length];
  const style = { width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) };
  // eslint-disable-next-line @next/next/no-img-element -- private, per-user image served by our own API
  if (src) return <img src={src} alt={name} width={size} height={size} style={style} className={cn("shrink-0 rounded-full object-cover ring-2 ring-line-strong/60", className)} />;
  return (
    <span aria-label={name} role="img" style={style} className={cn("inline-flex shrink-0 select-none items-center justify-center rounded-full border border-line font-mono font-bold", tone, className)}>
      {initialsOf(name)}
    </span>
  );
}