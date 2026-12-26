import { getPrefs } from "./prefs";

const PATTERNS = { tap: 8, saved: [12, 40, 12], rejected: 40 };

export function hasHaptics(): boolean {
  return "vibrate" in navigator;
}

/** Never the only feedback: many devices cannot do it. */
export function haptic(kind: keyof typeof PATTERNS): void {
  if (hasHaptics() && getPrefs().haptics) navigator.vibrate(PATTERNS[kind]);
}
