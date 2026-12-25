"use client";

import { useId, useState } from "react";

import { describedBy, FieldError } from "../../components/FieldFrame";
import { useT } from "../../hooks/i18n";
import { lastEmoji } from "./look";
import { messages } from "./messages";

/** One of the pictures offered, or any other one. */
export function EmojiChoice({
  value,
  options,
  onChange,
}: {
  value: string;
  options: readonly string[];
  onChange: (emoji: string) => void;
}) {
  const t = useT(messages);
  const id = useId();
  const [typed, setTyped] = useState(options.includes(value) ? "" : value);
  const [isWrong, setIsWrong] = useState(false);
  const error = isWrong ? t("noEmoji") : undefined;
  return (
    <div className="stack-3">
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-meta font-medium">{t("emoji")}</legend>
        <div className="grid grid-cols-6 gap-1.5 md:grid-cols-8">
          {options.map((option) => (
            <label
              key={option}
              className="grid h-12 cursor-pointer place-items-center text-[1.625rem] leading-none focus-box hover:bg-wash has-checked:mark-below"
            >
              <input
                type="radio"
                name={id}
                value={option}
                checked={option === value}
                onChange={() => {
                  setTyped("");
                  setIsWrong(false);
                  onChange(option);
                }}
                className="sr-only"
              />
              {option}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <div className="flex items-center justify-between gap-3">
          <label htmlFor={`${id}-any`} className="text-meta font-medium">
            {t("anyEmoji")}
          </label>
          <input
            id={`${id}-any`}
            name="emoji"
            value={typed}
            autoComplete="off"
            aria-invalid={isWrong || undefined}
            aria-describedby={describedBy(id, { error })}
            onBlur={() => setIsWrong(typed !== "" && !lastEmoji(typed))}
            onChange={(event) => {
              const text = event.target.value;
              const found = lastEmoji(text);
              setTyped(found ?? text);
              setIsWrong(false);
              if (found) onChange(found);
            }}
            className="field w-16 flex-none p-1 text-center text-[1.625rem] leading-none"
          />
        </div>
        {error && <FieldError id={`${id}-error`} text={error} />}
      </div>
    </div>
  );
}
