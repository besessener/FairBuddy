"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { Icon } from "../components/Icon";
import { useActions } from "../hooks/data";
import { useT } from "../hooks/i18n";
import { useGo } from "../hooks/screen";
import type { EntryId } from "../lib/client";
import { getHost } from "../lib/host";
import { moveOverlay, openOverlay } from "../lib/navigate";
import { showToast } from "../lib/toast";
import {
  type GroupUrl,
  groupsUrl,
  groupUrl,
  withoutOverlay,
} from "../lib/urls";
import { messages } from "./messages";
import {
  givePicture,
  hasFiles,
  picturesOf,
  type Target,
  targetOf,
} from "./pictures";

const rowOf = (target: EventTarget | null) =>
  (target as Element | null)?.closest?.<HTMLElement>("[data-entry]");

/** A receipt that is dropped or pasted anywhere finds its place. */
export function PictureDrop({ url }: { url: GroupUrl | null }) {
  const t = useT(messages);
  const go = useGo();
  const { keepPhoto, setEntryImage } = useActions();
  const [over, setOver] = useState<Target | null>(null);
  const isEditing = Boolean(url?.new || url?.edit);

  const attach = async (id: EntryId, picture: File, others: number) => {
    try {
      const { prepareImage } = await import("../lib/image");
      const jpeg = await prepareImage(picture, "receipt");
      await keepPhoto(jpeg); // so that it is safe before it is shown
      const { undo } = setEntryImage(url!.g, id, jpeg);
      const text = others
        ? t("onePicture", { count: others })
        : t("photoAdded");
      showToast({ text, undo: undo ?? undefined });
    } catch {
      showToast({ text: t("photoFailed"), tone: "error" });
    }
  };
  const put = ([picture, ...others]: File[], target: Target) => {
    if (!picture) return showToast({ text: t("onlyPictures") });
    if (target.kind === "row") {
      return void attach(target.id, picture, others.length);
    }
    givePicture(picture, others.length);
    if (target.kind === "editor") return;
    if (!url) return void go(groupsUrl({ newEntry: true }));
    const href = groupUrl({ ...withoutOverlay(url), new: true });
    (url.e ? moveOverlay : openOverlay)(href);
  };

  const isOff = (event: Event) => event.defaultPrevented || getHost() !== null;
  const onOver = useEffectEvent((event: DragEvent) => {
    if (isOff(event) || !hasFiles(event.dataTransfer)) return;
    // Without this the browser would leave the app and open the file.
    event.preventDefault();
    const target = targetOf(rowOf(event.target)?.dataset, isEditing);
    setOver((before) =>
      JSON.stringify(before) === JSON.stringify(target) ? before : target,
    );
  });
  const onLeave = useEffectEvent((event: DragEvent) => {
    if (event.relatedTarget === null) setOver(null);
  });
  const onDrop = useEffectEvent((event: DragEvent) => {
    setOver(null);
    if (isOff(event) || !hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    const target = targetOf(rowOf(event.target)?.dataset, isEditing);
    const pictures = picturesOf(event.dataTransfer);
    if (pictures) put(pictures, target);
  });
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    const pictures = picturesOf(event.clipboardData);
    // Text that comes with a picture, for example from a spreadsheet, is meant as text.
    if (
      isOff(event) ||
      !pictures?.length ||
      event.clipboardData?.getData("text")
    ) {
      return;
    }
    event.preventDefault();
    put(pictures, targetOf(rowOf(document.activeElement)?.dataset, isEditing));
  });

  useEffect(() => {
    document.addEventListener("dragover", onOver);
    document.addEventListener("dragleave", onLeave);
    document.addEventListener("drop", onDrop);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("dragover", onOver);
      document.removeEventListener("dragleave", onLeave);
      document.removeEventListener("drop", onDrop);
      document.removeEventListener("paste", onPaste);
    };
  }, []);

  const rowId = over?.kind === "row" ? over.id : null;
  useEffect(() => {
    const row = rowId && document.querySelector(`[data-entry="${rowId}"]`);
    if (!row) return;
    row.setAttribute("data-over", "");
    return () => row.removeAttribute("data-over");
  }, [rowId]);

  if (!over) return null;
  const words = {
    row: "dropRow",
    editor: "dropEditor",
    group: "dropGroup",
  } as const;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 flex items-end border-4 border-ink"
    >
      <p className="flex min-h-14 w-full items-center justify-center gap-3 bg-ink text-go text-ground">
        <Icon name="camera" />
        {t(words[over.kind])}
      </p>
    </div>
  );
}
