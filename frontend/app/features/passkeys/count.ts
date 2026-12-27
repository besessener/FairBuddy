import { authCodeOf } from "../../lib/auth/check";
import type { Session } from "../../lib/auth/session";

/** Who may still be in the account after a new password. */
export interface Others {
  /** How many passkeys. Null: nobody could tell. */
  count: number | null;
  /** The other sessions have ended. */
  isAlone: boolean;
}

/**
 * How many passkeys the account has. Null: nobody can tell now. Asks also where passkeys do not work, because they
 * open the account all the same.
 */
export async function countPasskeys(session: Session): Promise<number | null> {
  try {
    const passkeys = await session.run((cognito, accessToken) =>
      cognito.listPasskeys(accessToken),
    );
    return passkeys.length;
  } catch (error) {
    return authCodeOf(error) === "passkeyOff" ? 0 : null;
  }
}
