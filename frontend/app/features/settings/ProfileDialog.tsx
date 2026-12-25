"use client";

import { type FormEvent, type Ref, useId, useRef, useState } from "react";

import { Avatar } from "../../components/Avatar";
import { Slab } from "../../components/Slab";
import { ColorChoice } from "../../components/ColorChoice";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { useActions, useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { COLORS } from "../../lib/domain/limits";
import { haptic } from "../../lib/haptics";
import { common } from "../../lib/i18n/messages";
import { newProfile } from "../../lib/newProfile";
import { showToast } from "../../lib/toast";
import { textError } from "../member/people";
import { EmojiChoice } from "../newGroup/EmojiChoice";
import { FACES } from "./faces";
import { messages } from "./profile/messages";

export function ProfileDialog({ onClose }: { onClose: () => void }) {
  const t = useT(messages);
  const c = useT(common);
  const { putProfile } = useActions();
  const stored = useAppState((state) => state.profile);
  const [profile, setProfile] = useState(
    () => stored ?? newProfile("", navigator.languages),
  );
  const [error, setError] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const form = useId();

  const save = (event: FormEvent) => {
    event.preventDefault();
    const wrong = textError("name", profile.name);
    if (wrong) {
      setError(t(wrong));
      field.current?.focus();
      return;
    }
    const { undo } = putProfile({ ...profile, name: profile.name.trim() });
    haptic("saved");
    onClose();
    showToast({ text: t("saved"), undo: undo ?? undefined });
  };

  return (
    <Dialog
      title={t("title")}
      onClose={onClose}
      footer={
        <Slab icon="check" type="submit" form={form}>
          {c("save")}
        </Slab>
      }
    >
      <form id={form} noValidate onSubmit={save} className="stack-5">
        <div className="flex gap-3">
          <span className="pt-5.5">
            <Avatar
              name={profile.name}
              emoji={profile.emoji}
              color={profile.color}
              size={52}
            />
          </span>
          <div className="min-w-0 flex-1">
            <TextField
              ref={field as Ref<HTMLInputElement | HTMLTextAreaElement>}
              label={t("name")}
              name="name"
              value={profile.name}
              autoComplete="given-name"
              maxLength={40}
              error={error}
              hint={stored ? t("hint") : undefined}
              onChange={(name) => {
                setProfile({ ...profile, name });
                setError(undefined);
              }}
            />
          </div>
        </div>
        <EmojiChoice
          value={profile.emoji}
          options={FACES}
          onChange={(emoji) => setProfile((now) => ({ ...now, emoji }))}
        />
        <ColorChoice
          legend={t("color")}
          value={profile.color}
          options={COLORS}
          onChange={(color) => setProfile((now) => ({ ...now, color }))}
        />
      </form>
    </Dialog>
  );
}
