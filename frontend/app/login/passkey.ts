import { AuthError } from "../lib/auth/errors";
import type { Passkeys } from "../lib/auth/passkey";
import type { Session } from "../lib/auth/session";

/** One for the page: it knows which passkey was chosen when a second tap is needed. */
let passkeys: Passkeys | undefined;

export const loadPasskeys = () => import("../lib/auth/passkey");

export async function signInWithPasskey(
  session: Session,
  email: string,
  stay: boolean,
  signal: AbortSignal,
  onAgain?: () => void,
): Promise<void> {
  const { passkeysOf } = await loadPasskeys().catch(() => {
    throw new AuthError("offline");
  });
  passkeys ??= passkeysOf(session);
  await passkeys.signIn(email, stay, signal, onAgain);
}
