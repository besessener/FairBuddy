"use client";

import {
  type ChangeEvent,
  type MouseEvent,
  useId,
  useLayoutEffect,
  useRef,
} from "react";

import { useT } from "../hooks/i18n";
import { useIsTouch } from "../hooks/media";
import { Button } from "./Button";
import { FieldError } from "./FieldFrame";
import { Icon, type IconName } from "./Icon";
import { messages } from "./photo/messages";
import { Photo } from "./Photo";
import { Spinner } from "./Spinner";

/** The real file input covers the area, so a picture can also be dropped on it. */
function Pick({
  icon,
  label,
  onPick,
  onAsk,
  blocked,
  error,
  isCamera = false,
}: {
  /** None while something is on its way. */
  icon: IconName | null;
  label: string;
  onPick: (file: File) => void;
  onAsk?: (event: MouseEvent) => void;
  blocked: true | undefined;
  /** Id of the text that says what is wrong. */
  error: string | undefined;
  /** Goes to the camera for a picture of oneself at once, on a phone. */
  isCamera?: boolean;
}) {
  const id = useId();
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Without this, choosing the same file again would not be a change.
    event.target.value = "";
    if (file) onPick(file);
  };
  return (
    <div aria-disabled={blocked} className="focus-box word word-icon relative">
      {icon ? <Icon name={icon} /> : <Spinner />}
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        type="file"
        accept="image/*"
        capture={isCamera ? "user" : undefined}
        onClick={onAsk}
        onChange={pick}
        aria-disabled={blocked}
        aria-invalid={error ? true : undefined}
        aria-describedby={error}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </div>
  );
}

export function PhotoField({
  value,
  onPick,
  onAsk,
  onRemove,
  blocked,
  busy = false,
  error,
  isMe = false,
}: {
  value:
    | { kind: "stored"; groupId: string; imageId: string }
    | { kind: "local"; url: string }
    /** Of myself, which `Avatar` shows. */
    | { kind: "face" }
    | null;
  onPick: (file: File) => void;
  /** Before the camera or the list of files opens, which `preventDefault` stops. */
  onAsk?: (event: MouseEvent) => void;
  onRemove: () => void;
  /** Says that it is of no use at the moment. */
  blocked?: true;
  busy?: boolean;
  error?: string;
  /** Not every phone offers its camera when it is asked for a picture. */
  isMe?: boolean;
}) {
  const t = useT(messages);
  const isTouch = useIsTouch();
  const id = useId();
  const field = { onPick, onAsk, blocked, error: error && `${id}-error` };
  const buttons = useRef<HTMLDivElement>(null);
  const isRemoving = useRef(false);
  const isEmpty = !value;

  // The button that was pressed is gone with the photo, and the focus with it.
  useLayoutEffect(() => {
    if (isEmpty && isRemoving.current) {
      buttons.current?.querySelector("input")?.focus();
    }
    isRemoving.current = false;
  }, [isEmpty]);

  return (
    <div>
      {value && value.kind !== "face" && (
        <div className="mb-2 max-w-40">
          {value.kind === "stored" ? (
            <Photo {...value} alt={t("photoAlt")} width={4} height={3} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value.url}
              alt={t("photoAlt")}
              className="aspect-4/3 w-full rounded bg-wash object-contain"
            />
          )}
        </div>
      )}
      <div ref={buttons} className="flex flex-wrap items-center gap-x-6">
        {isMe && isTouch ? (
          <>
            <Pick
              {...field}
              icon={busy ? null : "camera"}
              label={t("takePhoto")}
              isCamera
            />
            <Pick {...field} icon="upload" label={t("choosePhoto")} />
          </>
        ) : (
          <Pick
            {...field}
            icon={busy ? null : "camera"}
            label={t(value ? "changePhoto" : "addPhoto")}
          />
        )}
        {value && (
          <Button
            aria-disabled={blocked}
            onClick={() => {
              isRemoving.current = true;
              onRemove();
            }}
          >
            {t("removePhoto")}
          </Button>
        )}
      </div>
      {error && <FieldError id={`${id}-error`} text={error} isAlert />}
    </div>
  );
}
