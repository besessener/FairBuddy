import {
  canUsePasskeys,
  declinePasskey,
  hasDeclinedPasskey,
  knownPasskey,
} from "../../lib/auth/passkeyMemory";
import { session } from "../../lib/auth/session";
import type { Group } from "../../lib/client";

type Strip = (typeof import("./PasskeyStrip"))["PasskeyStrip"];

let strip: Strip | null = null;

/**
 * While somebody types a password. Home then has all it needs to show the offer with its first drawing, and whoever
 * comes another way loads nothing.
 */
export async function prepareOffer(): Promise<void> {
  if (!canUsePasskeys() || hasDeclinedPasskey()) return;
  try {
    const isAble =
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (isAble) strip = (await import("./PasskeyStrip")).PasskeyStrip;
  } catch {
    // Nobody misses it, and the settings have it too.
  }
}

/**
 * Not while something more important waits, and not when this device knows a passkey of mine. Without "Stay signed in"
 * it may be the device of somebody else, who could open the account from then on.
 */
export function offerFor(groups: Group[]): Strip | null {
  const { status, stays, user } = session!.getState();
  const known = knownPasskey();
  const isWanted =
    status === "signed-in" &&
    stays &&
    groups.length > 0 &&
    !isBusy(groups) &&
    !(known && known.user === user);
  return isWanted ? strip : null;
}

export const isBusy = (groups: Group[]): boolean =>
  groups.some(({ toConfirm }) => toConfirm > 0);

/** `declined`: for good. */
export function endOffer(declined: boolean): void {
  strip = null;
  if (declined) declinePasskey();
}
