"use client";

import { useEffect, useRef, useState } from "react";

import { Dialog } from "../components/Dialog";
import { IconButton } from "../components/IconButton";
import { messages as shared } from "../components/photo/messages";
import { Photo } from "../components/Photo";
import { Spinner } from "../components/Spinner";
import { usePreview } from "../features/editor/ExtraFields";
import { type DraftApi, focusField } from "../features/editor/useEntryDraft";
import { useT } from "../hooks/i18n";
import type { Group } from "../lib/client";
import { messages } from "./messages";

function Picture({
  group,
  photo,
  isLarge = false,
}: {
  group: Group;
  photo: NonNullable<DraftApi["draft"]["photo"]>;
  isLarge?: boolean;
}) {
  const s = useT(shared);
  const url = usePreview(photo.kind === "local" ? photo.blobId : null);
  const [width, height] = isLarge ? [3, 4] : [4, 3];
  const alt = s("photoAlt");
  if (photo.kind === "stored") {
    const { imageId } = photo;
    return (
      <Photo
        groupId={group.id}
        imageId={imageId}
        alt={alt}
        width={width}
        height={height}
      />
    );
  }
  return (
    <span
      className={`grid place-items-center rounded-card bg-muted ${isLarge ? "" : "aspect-4/3"}`}
    >
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt}
          className={`object-contain ${isLarge ? "max-w-full" : "aspect-4/3 w-full"}`}
        />
      )}
    </span>
  );
}

/** The receipt stands above the amount, because it is read while the fields are filled in. */
export function DraftPicture({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(messages);
  const s = useT(shared);
  const open = useRef<HTMLButtonElement>(null);
  const [isLarge, setIsLarge] = useState(false);
  const { photo } = api.draft;
  const isThere = photo !== null;
  // Whoever chose it further down was in a field that is gone now.
  useEffect(() => {
    if (document.activeElement === document.body) open.current?.focus();
  }, [isThere]);

  if (!photo) {
    return (
      <div className="grid aspect-4/3 place-items-center rounded-card bg-muted">
        <Spinner />
      </div>
    );
  }
  return (
    <div className="relative">
      <button
        ref={open}
        type="button"
        aria-label={t("enlargePhoto")}
        title={t("enlargePhoto")}
        onClick={() => setIsLarge(true)}
        className="block w-full cursor-zoom-in rounded-card"
      >
        <Picture group={group} photo={photo} />
      </button>
      <IconButton
        icon="close"
        label={s("removePhoto")}
        className="absolute top-2 right-2 size-9 border border-control-border bg-card"
        onClick={() => {
          api.set({ photo: null });
          focusField("amount");
        }}
      />
      {isLarge && (
        <Dialog
          size="full"
          title={t("photo")}
          onClose={() => setIsLarge(false)}
        >
          <Picture group={group} photo={photo} isLarge />
        </Dialog>
      )}
    </div>
  );
}
