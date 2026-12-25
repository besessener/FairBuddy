"use client";

import { type Ref, useEffect, useId, useState } from "react";

import { useT } from "../hooks/translate";
import { announce } from "../lib/announce";
import { codeDigits, isWholeCode, RESEND_SECONDS } from "../lib/auth/check";
import { messages } from "./code/messages";
import { describedBy, FieldFrame } from "./FieldFrame";

/** Six digits from an email, typed, pasted or filled in by the phone, and a way to get new ones. */
export function CodeField({
  value,
  onChange,
  onWhole,
  onResend,
  isInvalid = false,
  ref,
}: {
  value: string;
  onChange: (code: string) => void;
  /** With the last digit. Left out where more has to be filled in. */
  onWhole?: (code: string) => void;
  /** Resolves with whether a code was sent. */
  onResend: () => Promise<boolean>;
  isInvalid?: boolean;
  ref?: Ref<HTMLInputElement>;
}) {
  const t = useT(messages);
  const id = useId();
  const [wait, setWait] = useState(RESEND_SECONDS);
  const isWaiting = wait > 0;
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setInterval(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearInterval(timer);
  }, [isWaiting]);

  const resend = async () => {
    if (isWaiting) return;
    setWait(RESEND_SECONDS);
    if (await onResend()) announce(t("sent"));
    else setWait(0);
  };
  const hint = t(onWhole ? "hint" : "hintSubmit");

  return (
    <div>
      <FieldFrame id={id} label={t("code")} hint={hint}>
        <input
          ref={ref}
          id={id}
          name="code"
          value={value}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          aria-invalid={isInvalid || undefined}
          aria-describedby={describedBy(id, { hint })}
          onChange={(event) => {
            const code = codeDigits(event.target.value);
            onChange(code);
            if (isWholeCode(code) && code !== value) onWhole?.(code);
          }}
          className="field text-center font-display text-title-lg tracking-[0.3em] tabular-nums"
        />
      </FieldFrame>
      <button
        type="button"
        aria-disabled={isWaiting || undefined}
        onClick={() => void resend()}
        className="mt-1 -ml-2 min-h-11 rounded-control px-2 text-small font-semibold tabular-nums underline underline-offset-4 aria-disabled:text-muted-foreground aria-disabled:no-underline"
      >
        {isWaiting ? t("againIn", { seconds: String(wait) }) : t("again")}
      </button>
    </div>
  );
}
