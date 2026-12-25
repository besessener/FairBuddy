export type Mode = "signin" | "signup" | "forgot";
/** The two steps after a code was sent live in memory only: their address must not get into the URL. */
type Step = Mode | "confirm" | "reset";

export interface Place {
  step: Step;
  /** What happened on the way here, said above the fields. */
  note: "sent" | "confirmed" | "secondCode" | "maybeSent" | "noPasskey" | null;
}

export function modeOf(params: URLSearchParams): Mode {
  const mode = params.get("mode");
  return mode === "signup" || mode === "forgot" ? mode : "signin";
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
