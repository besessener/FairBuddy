"use client";

import { useState } from "react";

import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { LIMITS } from "../../lib/domain/limits";
import { haptic } from "../../lib/haptics";
import { showToast } from "../../lib/toast";
import { textError } from "../member/people";
import { messages } from "./messages";

/** A name that is saved when the field is left, or with Enter. */
export function SavedField({
  field,
  label,
  stored,
  errors,
  onSave,
}: {
  field: "name" | "groupName";
  label: string;
  stored: string;
  errors: { required: string; length: string };
  /** Returns how to undo it. */
  onSave: (name: string) => { undo: (() => void) | null };
}) {
  const t = useT(messages);
  const { guard } = useOnlineOnly();
  // Null: nothing is being typed, so changes of others show.
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string>();

  const save = () => {
    if (typed === null) return;
    if (typed.trim() === stored) {
      setTyped(null);
      setError(undefined);
      return;
    }
    const wrong = textError(field, typed);
    if (wrong) {
      setError(wrong === "characters" ? t("badName") : errors[wrong]);
      haptic("rejected");
      return;
    }
    setTyped(null);
    guard(() => {
      const { undo } = onSave(typed.trim());
      showToast({ text: t("saved"), undo: undo ?? undefined });
    });
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <TextField
        label={label}
        name={field}
        value={typed ?? stored}
        autoComplete="off"
        maxLength={LIMITS[field]}
        error={error}
        onBlur={save}
        onChange={(text) => {
          setTyped(text);
          setError(undefined);
        }}
      />
    </form>
  );
}
