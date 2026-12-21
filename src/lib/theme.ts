"use client";
import { useCallback, useSyncExternalStore } from "react";

/** A user's choice; "system" follows the device's light/dark setting. */
export type ThemeChoice = "light" | "dark" | "emerald" | "system";
export type ThemeName = Exclude<ThemeChoice, "system">;

export const THEME_STORAGE_KEY = "gg-theme";
export const THEME_CHOICES: { id: ThemeChoice; label: string; hint: string }[] = [
  { id: "light", label: "Daylight Paper", hint: "Warm ledger cream & pine" },
  { id: "dark", label: "Late-Night Pantry", hint: "Warm walnut dark mode" },
  { id: "emerald", label: "Station Wagon", hint: "Logo pine, harvest gold & rust" },
  { id: "system", label: "Match device", hint: "Follows your phone or computer" },
];
/** Order the quick toggle cycles through. */
const CYCLE: ThemeName[] = ["light", "dark", "emerald"];
const EVENT = "gg-theme-change";

const isChoice = (v: unknown): v is ThemeChoice => v === "light" || v === "dark" || v === "emerald" || v === "system";

export function readChoice(): ThemeChoice {
  try { const v = localStorage.getItem(THEME_STORAGE_KEY); return isChoice(v) ? v : "light"; } catch { return "light"; }
}
const systemDark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
export const resolveTheme = (c: ThemeChoice): ThemeName => (c === "system" ? (systemDark() ? "dark" : "light") : c);

export function setThemeChoice(choice: ThemeChoice) {
  try { localStorage.setItem(THEME_STORAGE_KEY, choice); } catch { /* private mode: still applies for this page */ }
  document.documentElement.dataset.theme = resolveTheme(choice);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const mq = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
  const onSystem = () => { if (readChoice() === "system") { document.documentElement.dataset.theme = resolveTheme("system"); cb(); } };
  const onStorage = (e: StorageEvent) => { if (e.key === THEME_STORAGE_KEY) { document.documentElement.dataset.theme = resolveTheme(readChoice()); cb(); } };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage); // other tabs
  mq?.addEventListener("change", onSystem);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", onStorage); mq?.removeEventListener("change", onSystem); };
}

/** Current choice and resolved theme; renders "light" on the server and corrects on hydration. */
export function useTheme() {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "light" as ThemeChoice);
  const theme = useSyncExternalStore(subscribe, () => resolveTheme(readChoice()), () => "light" as ThemeName);
  const cycle = useCallback(() => setThemeChoice(CYCLE[(CYCLE.indexOf(theme) + 1) % CYCLE.length]), [theme]);
  return { choice, theme, setChoice: setThemeChoice, cycle };
}