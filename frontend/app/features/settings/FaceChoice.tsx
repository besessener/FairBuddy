"use client";

import { useId, useState } from "react";

import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import { lastEmoji } from "../newGroup/look";
import { FACES } from "./faces";
import { messages } from "./profile/messages";

/** The emoji on my avatar. */
export function FaceChoice({
  value,
  onChange,
}: {
  value: string;
  onChange: (emoji: string) => void;
}) {
  const t = useT(messages);
  const name = useId();
  const [typed, setTyped] = useState(FACES.includes(value) ? "" : value);
  const isWrong = typed !== "" && lastEmoji(typed) === null;
  return (
    <div className="space-y-4">
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-small font-semibold">
          {t("emoji")}
        </legend>
        <div className="grid grid-cols-6 gap-1.5 md:grid-cols-8">
          {FACES.map((face) => (
            <label
              key={face}
              className="grid h-12 cursor-pointer place-items-center rounded-control text-[1.625rem] leading-none hover:bg-muted has-checked:bg-accent-soft has-checked:inset-ring-2 has-checked:inset-ring-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground"
            >
              <input
                type="radio"
                name={name}
                value={face}
                checked={face === value}
                onChange={() => {
                  setTyped("");
                  onChange(face);
                }}
                className="sr-only"
              />
              {face}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        label={t("anyEmoji")}
        name="emoji"
        value={typed}
        autoComplete="off"
        error={isWrong ? t("noEmoji") : undefined}
        onChange={(text) => {
          const found = lastEmoji(text);
          setTyped(found ?? text);
          if (found) onChange(found);
        }}
      />
    </div>
  );
}
