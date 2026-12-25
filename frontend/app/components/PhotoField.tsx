"use client";

import { type ChangeEvent, useId } from "react";

import { useT } from "../hooks/i18n";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { messages } from "./photo/messages";
import { Photo } from "./Photo";
import { Spinner } from "./Spinner";

/** The real file input covers the area, so a picture can also be dropped on it. */
export function PhotoField({
  value,
  onPick,
  onRemove,
  busy = false,
  error,
}: {
  value:
    | { kind: "stored"; groupId: string; imageId: string }
    | { kind: "local"; url: string }
    | null;
  onPick: (file: File) => void;
  onRemove: () => void;
  busy?: boolean;
  error?: string;
}) {
  const t = useT(messages);
  const id = useId();

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Without this, choosing the same file again would not be a change.
    event.target.value = "";
    if (file) onPick(file);
  };
  const label = t(value ? "changePhoto" : "addPhoto");

  return (
    <div>
      {value && (
        <div className="mb-2 grid grid-cols-[10rem_auto] items-start justify-start gap-2">
          {value.kind === "stored" ? (
            <Photo {...value} alt={t("photoAlt")} width={4} height={3} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value.url}
              alt={t("photoAlt")}
              className="aspect-4/3 w-full rounded-card bg-muted object-contain"
            />
          )}
          <IconButton
            icon="close"
            label={t("removePhoto")}
            onClick={onRemove}
          />
        </div>
      )}
      <div className="relative flex min-h-13 items-center justify-center gap-2 rounded-control border border-dashed border-control-border bg-card px-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground">
        {busy ? <Spinner /> : <Icon name="camera" />}
        <label htmlFor={id} className="text-body font-medium">
          {label}
        </label>
        <input
          id={id}
          type="file"
          accept="image/*"
          onChange={pick}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </div>
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-1.5 flex gap-1.5 text-small font-medium text-destructive"
        >
          <span className="pt-0.5">
            <Icon name="warning" size={16} />
          </span>
          {error}
        </p>
      )}
    </div>
  );
}
