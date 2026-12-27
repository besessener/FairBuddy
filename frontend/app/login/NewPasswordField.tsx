"use client";

import { TextField } from "../components/TextField";
import { useT } from "../hooks/translate";
import { isLongEnough } from "../lib/auth/check";
import { authErrors } from "../lib/auth/messages";
import { messages } from "./messages";

export function NewPasswordField({
  value,
  wasSent,
  onChange,
}: {
  value: string;
  /** Before that nobody is told that it is too short. */
  wasSent: boolean;
  onChange: (value: string) => void;
}) {
  const t = useT(messages);
  const e = useT(authErrors);
  const isEnough = isLongEnough(value);
  const isShort = wasSent && !isEnough;
  return (
    <TextField
      label={t("newPassword")}
      name="new-password"
      type="password"
      autoComplete="new-password"
      value={value}
      hint={isShort ? undefined : t(isEnough ? "passwordGood" : "passwordHint")}
      error={isShort ? e("passwordWeak") : undefined}
      onChange={onChange}
    />
  );
}
