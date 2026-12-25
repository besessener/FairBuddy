"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { useT } from "../hooks/translate";
import {
  type Announcement,
  announce,
  clearAnnouncement,
  getAnnouncement,
  subscribeAnnouncement,
} from "../lib/announce";
import { getHost, subscribeHost } from "../lib/host";
import { inField, shortcutOf } from "../lib/keys";
import {
  closeToast,
  getToast,
  startToastClock,
  stopToastClock,
  subscribeToast,
  type Toast,
  undoToast,
} from "../lib/toast";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { messages } from "./messages";

const SILENT: Announcement = { polite: "", urgent: "" };

/** Empty when it appears and filled a moment later: only a change is read aloud. */
function LiveRegion() {
  const current = useSyncExternalStore(
    subscribeAnnouncement,
    getAnnouncement,
    getAnnouncement,
  );
  const [said, setSaid] = useState(SILENT);
  useEffect(() => {
    const say = setTimeout(() => setSaid(current), 100);
    const forget = setTimeout(clearAnnouncement, 3000);
    return () => {
      clearTimeout(say);
      clearTimeout(forget);
    };
  }, [current]);

  return (
    <div className="sr-only">
      <div role="status">{said.polite}</div>
      <div role="alert">{said.urgent}</div>
    </div>
  );
}

function ToastCard({ toast, inDialog }: { toast: Toast; inDialog: boolean }) {
  const t = useT(messages);
  const ref = useRef<HTMLElement>(null);
  const isError = toast.tone === "error";

  useEffect(() => {
    // A dialog that closes with the same change takes this card along; the page gets a new one.
    if (ref.current!.isConnected) ref.current!.showPopover();
  }, []);
  useEffect(() => {
    announce(toast.text, isError);
  }, [toast, isError]);

  const undo = () => {
    if (undoToast()) announce(t("undone"));
  };
  const onUndoKey = (event: KeyboardEvent) => {
    if (shortcutOf(event) !== "mod+z" || inField(event.target)) return;
    if (!undoToast()) return;
    event.preventDefault();
    announce(t("undone"));
  };
  useEffect(() => {
    addEventListener("keydown", onUndoKey);
    return () => removeEventListener("keydown", onUndoKey);
  });

  return (
    // Hovering and focusing only stop the clock; every action is a button inside.

    <section
      ref={ref}
      popover="manual"
      aria-label={t("messages")}
      onMouseEnter={stopToastClock}
      onMouseLeave={startToastClock}
      onFocus={stopToastClock}
      onBlur={startToastClock}
      className={`toast fixed inset-x-4 mx-auto w-fit max-w-[min(30rem,calc(100vw-2rem))] rounded-card bg-foreground p-0 text-background card-lift ${
        inDialog
          ? "top-4 bottom-auto"
          : "top-auto bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-6"
      }`}
    >
      <div className="flex min-h-14 items-center gap-1 py-1 pr-1.5 pl-4">
        {isError && <Icon name="warning" />}
        <p className="min-w-0 flex-1 px-1 py-2 text-body font-medium">
          {toast.text}
        </p>
        {toast.undo && (
          <button
            type="button"
            onClick={undo}
            className="min-h-11 rounded-control px-3 text-row underline decoration-2 underline-offset-4"
          >
            {t("undo")}
          </button>
        )}
        <IconButton
          icon="close"
          label={t("dismiss")}
          onClick={closeToast}
          className="hover:bg-background/15"
        />
      </div>
    </section>
  );
}

const pageOnServer = () => undefined;

/** Lives in the topmost open dialog, because everything outside a modal is inert. */
export function ToastHost() {
  const toast = useSyncExternalStore(subscribeToast, getToast, () => null);
  const host = useSyncExternalStore(subscribeHost, getHost, pageOnServer);
  if (host === undefined) return null;

  return createPortal(
    <>
      <LiveRegion />
      {toast && (
        <ToastCard key={toast.id} toast={toast} inDialog={host !== null} />
      )}
    </>,
    host ?? document.body,
  );
}
