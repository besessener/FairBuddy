"use client";

import { TextField } from "../components/TextField";
import { useT } from "../hooks/translate";
import { messages } from "./messages";

/** The address belongs to the page, so it stays when the form changes. */
export function EmailField({
  value,
  isBad,
  onChange,
}: {
  value: string;
  isBad: boolean;
  onChange: (value: string) => void;
}) {
  const t = useT(messages);
  return (
    <TextField
      label={t("email")}
      name="email"
      type="email"
      inputMode="email"
      autoComplete="username"
      value={value}
      error={isBad ? t("emailBad") : undefined}
      onChange={onChange}
    />
  );
}
