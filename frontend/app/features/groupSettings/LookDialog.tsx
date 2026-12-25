"use client";

import { useState } from "react";

import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Group } from "../../lib/client";
import { haptic } from "../../lib/haptics";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { LookPicker } from "../newGroup/LookPicker";
import { useLocalPhoto } from "../newGroup/usePicture";
import { messages } from "./messages";

export function LookDialog({
  group,
  onClose,
}: {
  group: Group;
  onClose: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const { updateGroup, setGroupImage } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const [emoji, setEmoji] = useState(group.emoji);
  const [color, setColor] = useState(group.color);
  const [photo, setPhoto] = useLocalPhoto();
  const [isRemoved, setRemoved] = useState(false);
  const stored = isRemoved ? null : group.imageId;

  const save = () => {
    const undos: ((() => void) | null)[] = [];
    if (emoji !== group.emoji || color !== group.color)
      undos.push(updateGroup(group.id, { emoji, color }).undo);
    if (photo || stored !== group.imageId)
      undos.push(setGroupImage(group.id, photo?.jpeg ?? null).undo);
    if (undos.length > 0) {
      haptic("saved");
      showToast({
        text: t("saved"),
        undo: undos.every(Boolean)
          ? () => undos.forEach((undo) => undo!())
          : undefined,
      });
    }
    onClose();
  };

  return (
    <Dialog
      title={t("look")}
      onClose={onClose}
      footer={
        <Button
          variant="primary"
          full
          aria-disabled={blocked}
          onClick={() => guard(save)}
        >
          {c("save")}
        </Button>
      }
    >
      <LookPicker
        mark={{
          emoji,
          color,
          imageUrl: photo?.url ?? (stored ? group.imageUrl : null),
        }}
        photo={
          photo
            ? { kind: "local", url: photo.url }
            : stored
              ? { kind: "stored", groupId: group.id, imageId: stored }
              : null
        }
        onEmoji={setEmoji}
        onColor={setColor}
        onPhoto={(jpeg) => {
          setPhoto(jpeg);
          setRemoved(jpeg === null);
        }}
      />
    </Dialog>
  );
}
