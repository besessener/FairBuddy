"use client";

import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import { messages } from "./account/messages";

/** Asked before what a borrowed device must not do: it stays signed in, but does not know the password. */
export function CurrentPassword({
  email,
  value,
  onChange,
  wasSent,
  isFirst = false,
}: {
  email: string;
  value: string;
  onChange: (value: string) => void;
  wasSent: boolean;
  /** Gets the focus when the dialog opens. */
  isFirst?: boolean;
}) {
  const t = useT(messages);
  return (
    <>
      {/* Tells password managers whose password it is. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        value={email}
        readOnly
        hidden
      />
      <TextField
        data-focus-first={isFirst || undefined}
        label={t("current")}
        name="current-password"
        type="password"
        autoComplete="current-password"
        value={value}
        error={wasSent && !value ? t("currentMissing") : undefined}
        onChange={onChange}
      />
    </>
  );
}
