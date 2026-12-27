"use client";

import { TextField } from "../components/TextField";
import { useT } from "../hooks/translate";
import { isLongEnough } from "../lib/auth/check";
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
      error={isShort ? t("passwordShort") : undefined}
      onChange={onChange}
    />
  );
}
