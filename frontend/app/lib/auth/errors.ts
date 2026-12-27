export type AuthErrorCode =
  | "credentials"
  | "locked"
  | "currentPassword"
  | "sessionEnded"
  | "unconfirmed"
  | "emailTaken"
  | "codeWrong"
  | "codeExpired"
  | "passwordWeak"
  | "tooMany"
  | "mailFailed"
  /** The person has closed the question for a passkey. Nothing to say about it. */
  | "cancelled"
  | "noPasskey"
  | "passkeyRefused"
  | "passkeyExists"
  | "passkeyLimit"
  | "passkeyExpired"
  | "passkeyUnsupported"
  | "passkeyOff"
  /** Signed in with the password from the email of the site, so a new one has to be chosen first. */
  | "newPassword"
  /** That password has expired, or was forgotten before it was used. */
  | "startPassword"
  | "inviteNeeded"
  | "accountsFull"
  /** Before something that opens the account for good, when the last sign-in was a while ago. */
  | "passwordNeeded"
  | "offline"
  | "unknown";

export class AuthError extends Error {
  constructor(
    readonly code: AuthErrorCode,
    /** Cognito's own name of the error, never its text. */
    readonly type = "",
  ) {
    super(code);
    this.name = "AuthError";
  }
}
