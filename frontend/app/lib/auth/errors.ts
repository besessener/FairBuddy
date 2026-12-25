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
