/** Subtle mobile haptic feedback; safely no-ops on desktop, SSR, or reduced-motion devices. */
export function hapticTick(pattern: number | number[] = 10) {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  if (typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore browser permission or unsupported vibration errors.
    }
  }
}