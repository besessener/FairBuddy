"use client";

import {
  type FormEvent,
  type MouseEvent,
  useId,
  useRef,
  useState,
} from "react";

import { Avatar } from "../../components/Avatar";
import { Slab } from "../../components/Slab";
import { ColorChoice } from "../../components/ColorChoice";
import { Dialog } from "../../components/Dialog";
import { PhotoField } from "../../components/PhotoField";
import { TextField } from "../../components/TextField";
import { useActions, useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { useSend } from "../../hooks/send";
import type { ImageId } from "../../lib/client";
import type { Crop } from "../../lib/crop";
import { COLORS, LIMITS } from "../../lib/domain/limits";
import { haptic } from "../../lib/haptics";
import { MAX_INPUT_BYTES, measure, prepareImage } from "../../lib/image";
import { common } from "../../lib/i18n/messages";
import { newProfile } from "../../lib/newProfile";
import { showToast } from "../../lib/toast";
import { textError } from "../member/people";
import { EmojiChoice } from "../newGroup/EmojiChoice";
import { messages as group } from "../newGroup/messages";
import type { Cropper } from "./Cropper";
import { FACES } from "./faces";
import { changePhoto } from "./photo";
import { messages } from "./profile/messages";

/** What a chosen file needs to become a photo. */
interface Picked {
  file: File;
  url: string;
  picture: { width: number; height: number };
  Crop: typeof Cropper;
}

const loadCropper = () => import("./Cropper");

export function ProfileDialog({ onClose }: { onClose: () => void }) {
  const t = useT(messages);
  const c = useT(common);
  const g = useT(group);
  const { putProfile, keepPhoto, readPhoto } = useActions();
  const { send, isBusy } = useSend();
  const { guard, blocked } = useOnlineOnly();
  const stored = useAppState((state) => state.profile);
  const [profile, setProfile] = useState(
    () => stored ?? newProfile("", navigator.languages),
  );
  const [error, setError] = useState<string>();
  /** Null for none. Undefined: not touched, so it stays what it is, also when another device changes it now. */
  const [chosen, setChosen] = useState<ImageId | null>();
  /** Null when one was dealt with: then saving is next, and no keyboard comes up for the name. */
  const [picked, setPicked] = useState<Picked | null>();
  const [isOpening, setIsOpening] = useState(false);
  const [isCropping, setIsCropping] = useState(false);
  /** What is being cropped, until somebody goes back. */
  const cropping = useRef<Picked>(undefined);
  const [photoError, setPhotoError] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const form = useId();
  const old = stored?.imageId ?? null;
  const photo = chosen === undefined ? old : chosen;

  /** Nobody should take a picture for nothing. While they do, the next step is loaded. */
  const ask = (event: MouseEvent) => {
    if (blocked) event.preventDefault();
    guard(() => void loadCropper().catch(() => undefined));
  };
  const pick = async (file: File) => {
    setPhotoError(undefined);
    if (file.size > MAX_INPUT_BYTES) return setPhotoError(g("photoSize"));
    setIsOpening(true);
    try {
      const [{ Cropper: Crop }, picture] = await Promise.all([
        loadCropper(),
        measure(file).catch(() => null),
      ]);
      if (!picture) return setPhotoError(g("photoType"));
      setPicked({ file, url: URL.createObjectURL(file), picture, Crop });
    } catch {
      showToast({ text: c("needsConnection") });
    } finally {
      setIsOpening(false);
    }
  };
  const leaveCrop = () => {
    if (picked) URL.revokeObjectURL(picked.url);
    cropping.current = undefined;
    setIsCropping(false);
    setPicked(null);
  };
  const crop = async (part: Crop) => {
    if (!picked || isCropping) return;
    cropping.current = picked;
    setIsCropping(true);
    const jpeg = await prepareImage(picked.file, "face", part).catch(
      () => null,
    );
    const id = jpeg && (await keepPhoto(jpeg));
    if (cropping.current !== picked) return;
    if (id) setChosen(id);
    else setPhotoError(g("photoType"));
    leaveCrop();
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const wrong = textError("name", profile.name);
    if (wrong) {
      setError(t(wrong));
      field.current?.focus();
      return;
    }
    if (isBusy) return;
    const isNew = chosen !== undefined;
    // A trial forgets the old picture as soon as there is another.
    const [jpeg, before] = await Promise.all(
      [chosen, old].map(async (id) => (isNew && id ? readPhoto(id) : null)),
    );
    const sendPhoto = (id: ImageId | null, picture: Blob | null = null) =>
      send((client) => changePhoto(client, id, picture));
    const put = () => putProfile({ ...profile, name: profile.name.trim() });
    // A photo needs a profile. If there is one, the photo comes first: when that fails nothing has changed.
    const first = stored ? null : put();
    if (isNew && !(await sendPhoto(chosen, jpeg))) return;
    const { undo } = first ?? put();
    haptic("saved");
    onClose();
    const isLost = isNew && old && !before;
    const restore = () => {
      undo?.();
      if (isNew) void sendPhoto(old, before);
    };
    showToast({
      text: t("saved"),
      undo: undo && !isLost ? restore : undefined,
    });
  };

  return (
    <Dialog
      title={t(picked ? "cropTitle" : "title")}
      onClose={onClose}
      onBack={picked ? leaveCrop : undefined}
      isStep={Boolean(picked)}
      footer={
        <Slab
          icon="check"
          type="submit"
          form={form}
          busy={isBusy || isCropping}
          data-focus-first={picked === null || undefined}
        >
          {picked ? t("usePhoto") : c("save")}
        </Slab>
      }
    >
      {picked ? (
        <picked.Crop
          {...picked}
          form={form}
          onUse={(part) => void crop(part)}
        />
      ) : (
        <form id={form} noValidate onSubmit={save} className="stack-5">
          <div className="flex gap-3">
            <span className="pt-5.5">
              <Avatar
                name={profile.name}
                emoji={profile.emoji}
                color={profile.color}
                imageId={photo}
                size={52}
              />
            </span>
            <div className="min-w-0 flex-1">
              <TextField
                ref={field}
                label={t("name")}
                name="name"
                value={profile.name}
                autoComplete="given-name"
                maxLength={LIMITS.name}
                error={error}
                hint={stored ? t("hint") : undefined}
                onChange={(name) => {
                  setProfile({ ...profile, name });
                  setError(undefined);
                }}
              />
            </div>
          </div>
          <div>
            <PhotoField
              isMe
              value={photo ? { kind: "face" } : null}
              onAsk={ask}
              onPick={(file) => guard(() => void pick(file))}
              onRemove={() => guard(() => setChosen(old ? null : undefined))}
              blocked={blocked}
              busy={isOpening}
              error={photoError}
            />
            <p className="text-meta text-muted">
              {t("photoSeen")} {photo && t("emojiLater")}
            </p>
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
      )}
    </Dialog>
  );
}
