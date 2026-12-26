"use client";

import { useState } from "react";

import { Dialog } from "../../components/Dialog";
import { Photo } from "../../components/Photo";
import { useT } from "../../hooks/i18n";
import type { GroupId } from "../../lib/client";
import { messages } from "./messages";

/** The photo of an entry, which opens large. */
export function EntryPhoto({
  groupId,
  imageId,
  title,
}: {
  groupId: GroupId;
  imageId: string;
  /** Of the entry. */
  title: string;
}) {
  const t = useT(messages);
  const [isLarge, setIsLarge] = useState(false);
  const photo = { groupId, imageId, alt: t("photoOf", { title }) };
  return (
    <>
      <button
        type="button"
        aria-label={t("openPhoto", { title })}
        onClick={() => setIsLarge(true)}
        className="mt-1 block w-44"
      >
        <Photo {...photo} width={4} height={3} />
      </button>
      {isLarge && (
        <Dialog
          size="full"
          title={t("photo")}
          onClose={() => setIsLarge(false)}
        >
          <Photo {...photo} width={3} height={4} />
        </Dialog>
      )}
    </>
  );
}
