import { countPasskeys, type Others } from "../features/passkeys/count";
import type { Session } from "../lib/auth/session";

/** What is known once a forgotten password is replaced. */
export interface Reset {
  /** The new one. */
  password: string;
  /** Nobody had confirmed the address before. */
  isNew: boolean;
  /** The other sessions have ended. */
  isAlone: boolean;
}

/**
 * Who may still be in the account. Before its address was confirmed its owner could not get in, so a passkey in there
 * belongs to somebody else who signed up with it, and goes.
 */
export async function othersAfter(
  session: Session,
  { password, isNew, isAlone }: Reset,
): Promise<Others> {
  const count = await countPasskeys(session);
  if (!isNew) return { count, isAlone };
  const end = async () => {
    if (count !== 0) {
      await session.run(async (cognito, accessToken) => {
        const passkeys = await cognito.listPasskeys(accessToken);
        await Promise.all(
          passkeys.map(({ id }) => cognito.removePasskey(accessToken, id)),
        );
      });
    }
    // Whoever came in with one is still signed in, also if they have removed it themselves.
    await session.renew(password, true);
  };
  const isDone = await end().then(
    () => true,
    () => false,
  );
  // Another one may have come in between.
  return { count: await countPasskeys(session), isAlone: isDone };
}
