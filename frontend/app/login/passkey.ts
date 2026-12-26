import { AuthError } from "../lib/auth/errors";
import type { Session } from "../lib/auth/session";

export const loadPasskeys = () => import("../lib/auth/passkey");

export async function signInWithPasskey(
  session: Session,
  email: string,
  stay: boolean,
  signal: AbortSignal,
): Promise<void> {
  const { passkeysOf } = await loadPasskeys().catch(() => {
    throw new AuthError("offline");
  });
  await passkeysOf(session).signIn(email, stay, signal);
}
