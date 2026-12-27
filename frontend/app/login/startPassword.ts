import { authCodeOf } from "../lib/auth/check";
import type { Session } from "../lib/auth/session";

/**
 * Signs in with a password of one's own, which takes the place of the one from our email. It asks for the sign-in anew,
 * because Cognito waits only three minutes for the answer.
 */
export function choosePassword(
  session: Session,
  email: string,
  start: string,
  password: string,
  stay: boolean,
): Promise<void> {
  const address = email.trim().toLowerCase();
  return session.enter(async (cognito) => {
    let waiting: string;
    try {
      waiting = await cognito.askNewPassword(address, start);
    } catch (error) {
      if (authCodeOf(error) !== "credentials") throw error;
      // The first try got through, and only its answer was lost.
      return cognito.signIn(address, password);
    }
    return cognito.answerNewPassword(address, waiting, password);
  }, stay);
}
