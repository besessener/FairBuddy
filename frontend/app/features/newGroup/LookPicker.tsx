"use client";

import type { ComponentProps } from "react";

import { ColorChoice } from "../../components/ColorChoice";
import { GroupMark } from "../../components/GroupMark";
import { PhotoField } from "../../components/PhotoField";
import { useT } from "../../hooks/i18n";
import type { Color, Group } from "../../lib/client";
import { COLORS } from "../../lib/domain/limits";
import { EmojiChoice } from "./EmojiChoice";
import { EMOJI } from "./look";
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

  return (
    <div className="stack-5">
      <GroupMark group={mark} size={64} />
      <EmojiChoice value={emoji} options={EMOJI} onChange={onEmoji} />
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
