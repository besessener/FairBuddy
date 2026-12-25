"use client";

import { type ComponentProps, useId, useState } from "react";

import { ColorChoice } from "../../components/ColorChoice";
import { GroupMark } from "../../components/GroupMark";
import { PhotoField } from "../../components/PhotoField";
import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import type { Color, Group } from "../../lib/client";
import { COLORS } from "../../lib/domain/limits";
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
  const picture = usePicture(onPhoto);
  const t = useT(messages);
  const name = useId();
  const [typed, setTyped] = useState(EMOJI.includes(emoji) ? "" : emoji);
  const [error, setError] = useState<string>();

  return (
    <div className="space-y-5">
      <GroupMark group={mark} size={64} />
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-meta font-medium">{t("emoji")}</legend>
        <div className="grid grid-cols-6 gap-1.5">
          {EMOJI.map((option) => (
            <label
              key={option}
              className="grid h-12 cursor-pointer place-items-center rounded text-[1.625rem] leading-none focus-box hover:bg-wash has-checked:inset-ring-2 has-checked:inset-ring-ink"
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
      <ColorChoice
        legend={t("color")}
        value={color}
        options={COLORS}
        onChange={onColor}
      />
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
