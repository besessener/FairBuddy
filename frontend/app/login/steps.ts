import type { Access } from "../lib/client";

export type Mode = "signin" | "signup" | "forgot";
/** Without an invite somebody has to ask, or there is no room. */
type SignUpStep = "signup" | "ask" | "full";
/** The others live in memory only: the address or the password in them must not get into the URL. */
export type Step = Mode | SignUpStep | "asked" | "confirm" | "reset" | "choose";
/** Those with an address of their own. */
export const MODES: readonly Step[] = ["signin", "signup", "forgot"];

export interface Place {
  step: Step;
  /** What happened on the way here, said above the fields. */
  note:
    | "sent"
    | "confirmed"
    | "secondCode"
    | "maybeSent"
    | "noPasskey"
    | "inviteNeeded"
    | null;
}

export function modeOf(params: URLSearchParams): Mode {
  const mode = params.get("mode");
  return mode === "signup" || mode === "forgot" ? mode : "signin";
}

/** What somebody finds who wants an account. Null until it is known who may have one. */
export function signUpStep(
  invite: string | undefined,
  access: Access | null,
): SignUpStep | null {
  // With an invite nobody waits for the answer. Whether there is room shows when signing up.
  if (invite) return "signup";
  if (!access) return null;
  if (access.limit === null) return "signup";
  return access.isFull ? "full" : "ask";
}

/** After "Send code" on a forgotten password. Both look the same, so nobody learns whether an account exists. */
export function afterForgot(result: "reset" | "confirm"): Place {
  return { step: result, note: "maybeSent" };
}

/** Where the code of an address leads when its password is not known. */
export function afterConfirm(mode: Mode): Place {
  return mode === "forgot"
    ? { step: "reset", note: "secondCode" }
    : { step: "signin", note: "confirmed" };
}
