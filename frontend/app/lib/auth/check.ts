import { AuthError, type AuthErrorCode } from "./errors";

const PASSWORD_LENGTH = 12;
const CODE_LENGTH = 6;
/** Until a new code can be asked for. */
export const RESEND_SECONDS = 30;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@.]+$/;

/** Only what is certainly wrong. Whether an address exists is what the code finds out. */
export function isEmail(text: string): boolean {
  return EMAIL.test(text.trim());
}

/** The only rule of the server. */
export function isLongEnough(password: string): boolean {
  return password.length >= PASSWORD_LENGTH;
}

/** What people type or paste, such as "123 456" or a whole sentence from the email. */
export function codeDigits(text: string): string {
  return text.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

export function isWholeCode(code: string): boolean {
  return code.length === CODE_LENGTH;
}

export function authCodeOf(error: unknown): AuthErrorCode {
  return error instanceof AuthError ? error.code : "unknown";
}
