import { session } from "./auth/session";

/** What this device knows about notifications. Small, because the page for the activity asks here first. */
const ANSWERED_KEY = "fairbuddy.push-answered";
/**
 * The registration that the server knows: its address, the language and the sign-in it belongs to. The key begins like
 * all others of the account, so signing out removes it too.
 */
export const PUSH_MARK = "fairbuddy.cloud:push";

/**
 * "none": this build, browser or window has no notifications. "install": Safari on an iPhone has them only for apps on
 * the home screen. "visit": without "Stay signed in" a borrowed device would go on showing amounts.
 */
export type PushState = "none" | "install" | "blocked" | "visit" | "off" | "on";

const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage is blocked: then nobody stays signed in either, and there are no notifications.
  }
}

export const readMark = () => read(PUSH_MARK);

export function writeMark(mark: string | null): void {
  write(PUSH_MARK, mark);
  listeners.forEach((listener) => listener());
}

export function pushState(): PushState {
  const { serviceWorker, standalone } = navigator as Navigator & {
    serviceWorker?: ServiceWorkerContainer;
    standalone?: boolean;
  };
  if (!process.env.NEXT_PUBLIC_PUSH_KEY) return "none";
  if (!("PushManager" in window)) {
    return standalone === false ? "install" : "none";
  }
  if (!serviceWorker || !("Notification" in window)) return "none";
  if (Notification.permission === "denied") return "blocked";
  if (!session?.getState().stays) return "visit";
  return Notification.permission === "granted" && readMark() ? "on" : "off";
}

/** Also when another tab has changed it, or somebody comes back from the settings of the browser. */
export function subscribePush(listener: () => void): () => void {
  listeners.add(listener);
  addEventListener("storage", listener);
  document.addEventListener("visibilitychange", listener);
  return () => {
    listeners.delete(listener);
    removeEventListener("storage", listener);
    document.removeEventListener("visibilitychange", listener);
  };
}

/** Yes or no: this device has decided, so nobody asks again. */
export function answerPush(): void {
  write(ANSWERED_KEY, "true");
}

export function hasAnsweredPush(): boolean {
  return read(ANSWERED_KEY) !== null;
}
