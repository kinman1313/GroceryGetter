"use client";
import { Check, Leaf, Monitor, Moon, Sun } from "lucide-react";
import { THEME_CHOICES, useTheme, type ThemeChoice, type ThemeName } from "@/lib/theme";
import { cn } from "./ui";

/** Swatch colors for the picker: page, card, accent, text. Kept in sync with globals.css. */
const SWATCH: Record<ThemeName, [string, string, string, string]> = {
  light: ["#faf8f2", "#ffffff", "#1f7a3f", "#14201a"],
  dark: ["#0e1411", "#151d19", "#278a4b", "#e6ece8"],
  emerald: ["#173526", "#1c3d2c", "#d9a441", "#f3e7c6"],
};
const ICON: Record<ThemeChoice, typeof Sun> = { light: Sun, dark: Moon, emerald: Leaf, system: Monitor };

function Swatch({ theme }: { theme: ThemeName }) {
  const [page, card, accent, ink] = SWATCH[theme];
  return (
    <span className="flex h-12 w-full overflow-hidden rounded-lg border border-line" style={{ background: page }} aria-hidden>
      <span className="m-1.5 flex flex-1 flex-col justify-center gap-1 rounded-md px-1.5" style={{ background: card }}>
        <span className="h-1.5 w-3/4 rounded-full" style={{ background: ink, opacity: 0.85 }} />
        <span className="h-1.5 w-1/2 rounded-full" style={{ background: ink, opacity: 0.45 }} />
      </span>
      <span className="my-auto mr-2 h-5 w-5 rounded-full" style={{ background: accent }} />
    </span>
  );
}

/** Settings → Appearance: pick a theme (saved on this device). */
export function ThemePicker() {
  const { choice, setChoice } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {THEME_CHOICES.map((t) => {
        const on = choice === t.id;
        const Icon = ICON[t.id];
        return (
          <button key={t.id} type="button" role="radio" aria-checked={on} data-theme-choice={t.id} onClick={() => setChoice(t.id)}
            className={cn("relative flex flex-col gap-2 rounded-xl border-2 p-2.5 text-left transition", on ? "border-leaf-600 bg-leaf-50" : "border-line hover:border-leaf-500")}>
            {t.id === "system"
              ? <span className="grid h-12 grid-cols-2 gap-1"><Swatch theme="light" /><Swatch theme="dark" /></span>
              : <Swatch theme={t.id} />}
            <span className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="h-4 w-4 text-leaf-700" />{t.label}</span>
            <span className="text-xs text-ink-soft">{t.hint}</span>
            {on && <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-leaf-600 text-on-accent"><Check className="h-3.5 w-3.5" /></span>}
          </button>
        );
      })}
    </div>
  );
}

/** One-tap toggle for headers: Light → Dark → Emerald. */
export function ThemeToggle({ className }: { className?: string }) {
  const { theme, cycle } = useTheme();
  const next = theme === "light" ? "dark" : theme === "dark" ? "emerald" : "light";
  const Icon = ICON[theme];
  return (
    <button type="button" onClick={cycle} className={cn("btn-ghost btn-sm", className)} aria-label={`Theme: ${theme}. Switch to ${next}`} title={`Switch to ${next} theme`} data-testid="theme-toggle">
      <Icon className="h-4 w-4" />
    </button>
  );
}
