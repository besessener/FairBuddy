"use client";

import { type ComponentProps, useId, useState } from "react";

import { GroupMark } from "../../components/GroupMark";
import { Icon } from "../../components/Icon";
import { PhotoField } from "../../components/PhotoField";
import { TextField } from "../../components/TextField";
import { TILES } from "../../components/tiles";
import { useT } from "../../hooks/i18n";
import type { Color, Group } from "../../lib/client";
import { COLORS } from "../../lib/domain/limits";
import { colors } from "../../lib/i18n/messages";
import { EMOJI, lastEmoji } from "./look";
import { messages } from "./messages";
import { usePicture } from "./usePicture";

/** Emoji, color and photo of a group. Every choice shows at once. */
export function LookPicker({
  mark,
  photo,
  onEmoji,
  onColor,
  onPhoto,
}: {
  mark: Pick<Group, "emoji" | "color" | "imageUrl">;
  photo: ComponentProps<typeof PhotoField>["value"];
  onEmoji: (emoji: string) => void;
  onColor: (color: Color) => void;
  onPhoto: (jpeg: Blob | null) => void;
}) {
  const { emoji, color } = mark;
  const colorName = useT(colors);
  const picture = usePicture(onPhoto);
  const t = useT(messages);
  const name = useId();
  const [typed, setTyped] = useState(EMOJI.includes(emoji) ? "" : emoji);
  const [error, setError] = useState<string>();

  return (
    <div className="space-y-5">
      <div className="flex justify-center">
        <GroupMark group={mark} size={64} />
      </div>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-small font-semibold">
          {t("emoji")}
        </legend>
        <div className="grid grid-cols-6 gap-1.5">
          {EMOJI.map((option) => (
            <label
              key={option}
              className="grid h-12 cursor-pointer place-items-center rounded-control text-[1.625rem] leading-none hover:bg-muted has-checked:bg-accent-soft has-checked:inset-ring-2 has-checked:inset-ring-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground"
            >
              <input
                type="radio"
                name={`${name}-emoji`}
                value={option}
                checked={option === emoji}
                onChange={() => {
                  setTyped("");
                  setError(undefined);
                  onEmoji(option);
                }}
                className="sr-only"
              />
              {option}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        label={t("anyEmoji")}
        name="emoji"
        value={typed}
        autoComplete="off"
        error={error}
        onBlur={() =>
          setError(typed && !lastEmoji(typed) ? t("noEmoji") : undefined)
        }
        onChange={(text) => {
          const found = lastEmoji(text);
          setTyped(found ?? text);
          if (!found) return;
          setError(undefined);
          onEmoji(found);
        }}
      />
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-small font-semibold">
          {t("color")}
        </legend>
        <div className="grid grid-cols-4 gap-3 md:grid-cols-8">
          {COLORS.map((option) => (
            <label
              key={option}
              title={colorName(option)}
              className={`mx-auto grid size-11 cursor-pointer place-items-center rounded-full text-[#20241a] ${TILES[option]} has-checked:outline-2 has-checked:outline-offset-2 has-checked:outline-foreground has-focus-visible:outline-3 has-focus-visible:outline-offset-4 has-focus-visible:outline-foreground`}
            >
              <input
                type="radio"
                name={`${name}-color`}
                value={option}
                checked={option === color}
                onChange={() => onColor(option)}
                className="sr-only"
              />
              <span className="sr-only">{colorName(option)}</span>
              {option === color && <Icon name="check" />}
            </label>
          ))}
        </div>
      </fieldset>
      <PhotoField
        value={photo}
        onPick={picture.pick}
        onRemove={() => onPhoto(null)}
        busy={picture.busy}
        error={picture.error}
      />
    </div>
  );
}
