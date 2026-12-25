"use client";

import { type Ref, useId, useState } from "react";

import { useT } from "../hooks/translate";
import { describedBy, FieldFrame } from "./FieldFrame";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { messages } from "./field/messages";

export function TextField({
  label,
  name,
  value,
  onChange,
  onBlur,
  error,
  hint,
  hideLabel,
  look = "box",
  multiline = false,
  type = "text",
  ref,
  ...input
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  hint?: string;
  /** The label stays for screen readers. */
  hideLabel?: boolean;
  /** `line`: the only field of a form, large and with a line below. */
  look?: "box" | "line";
  multiline?: boolean;
  /** A password gets a button that shows it. */
  type?: "text" | "email" | "password" | "date" | "search";
  inputMode?: "text" | "decimal" | "numeric" | "none" | "email";
  autoComplete?: string;
  maxLength?: number;
  placeholder?: string;
  ref?: Ref<HTMLInputElement | HTMLTextAreaElement>;
}) {
  const t = useT(messages);
  const id = useId();
  const [shown, setShown] = useState(false);

  const shared = {
    ...input,
    id,
    name,
    value,
    onBlur,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy(id, { error, hint }),
    onChange: (event: { target: { value: string } }) =>
      onChange(event.target.value),
  };
  const machineText = type === "email" || type === "password";

  return (
    <FieldFrame
      id={id}
      label={label}
      hideLabel={hideLabel}
      error={error}
      hint={hint}
    >
      {multiline ? (
        <textarea
          {...shared}
          ref={ref as Ref<HTMLTextAreaElement>}
          rows={3}
          className={`field resize-none field-sizing-content ${look === "line" ? "field-line min-h-16 text-body" : ""}`}
        />
      ) : (
        <div className="relative">
          {type === "search" && (
            <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-muted">
              <Icon name="search" />
            </span>
          )}
          <input
            {...shared}
            ref={ref as Ref<HTMLInputElement>}
            type={shown ? "text" : type}
            autoCapitalize={machineText ? "none" : undefined}
            spellCheck={machineText ? false : undefined}
            enterKeyHint={type === "search" ? "search" : undefined}
            className={`field ${look === "line" ? "field-line" : ""} ${type === "search" ? "pl-10" : ""} ${type === "search" || type === "password" ? "pr-12" : ""}`}
          />
          {type === "password" && (
            <IconButton
              icon={shown ? "eyeOff" : "eye"}
              label={t("showPassword")}
              aria-pressed={shown}
              onClick={() => setShown(!shown)}
              className="absolute inset-y-0.5 right-0.5"
            />
          )}
          {type === "search" && value && (
            <IconButton
              icon="close"
              label={t("clear")}
              onClick={() => {
                onChange("");
                document.getElementById(id)?.focus();
              }}
              className="absolute inset-y-0.5 right-0.5"
            />
          )}
        </div>
      )}
    </FieldFrame>
  );
}
