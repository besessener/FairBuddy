"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";

import { useLanguage } from "../hooks/language";
import { useT } from "../hooks/translate";
import {
  announce,
  getAnnouncement,
  sayAnnouncement,
  subscribeAnnouncement,
} from "../lib/announce";
import { getHost, subscribeHost } from "../lib/host";
import { inField, modKey, shortcutOf } from "../lib/keys";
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

/** Empty when it appears and filled a moment later: only a change is read aloud. */
function LiveRegion() {
  const current = useSyncExternalStore(
    subscribeAnnouncement,
    getAnnouncement,
    getAnnouncement,
  );
  const [said, setSaid] = useState({ polite: "", urgent: "" });
  useEffect(() => {
    const say = setTimeout(() => setSaid(sayAnnouncement()), 100);
    return () => clearTimeout(say);
  }, [current]);

  return (
    <div className="sr-only">
      <div role="status">{said.polite}</div>
      <div role="alert">{said.urgent}</div>
    </div>
  );
}

/** What opens the entries on screen, from top to bottom. */
const rows = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      "a[data-entry], [data-entry] a[data-row]",
    ),
  ].filter((row) => row.checkVisibility());

/**
 * Closing the card or undoing can take the focus along. Then it goes to the row that came back, to where it was
 * before the card, to the neighbour of a row that left, or to the title.
 */
function keepFocus(before: Element | null, act: () => void): void {
  const old = rows();
  const place = old.indexOf(document.activeElement as HTMLElement);
  act();
  setTimeout(() => {
    if (document.activeElement !== document.body) return;
    const now = rows();
    const target =
      now.find((row) => !old.includes(row)) ??
      (before?.isConnected ? before : now[Math.min(place, now.length - 1)]) ??
      document.querySelector("main h1");
    (target as HTMLElement | null)?.focus();
  }, 100);
}

/** In a dialog the card stands above what is at its foot, and never on the title. */
function bottomIn(dialog: HTMLElement): string {
  const foot = dialog.querySelector(".foot")?.getBoundingClientRect().top;
  return `${innerHeight - (foot ?? dialog.getBoundingClientRect().bottom) + 12}px`;
}

function ToastCard({
  toast,
  dialog,
}: {
  toast: Toast;
  dialog: HTMLElement | null;
}) {
  const t = useT(messages);
  const ref = useRef<HTMLElement>(null);
  const before = useRef<Element>(null);
  const isError = toast.tone === "error";

  useEffect(() => {
    const card = ref.current!;
    // A dialog that closes with the same change takes this card along; the page gets a new one.
    if (!card.isConnected) return;
    if (dialog) card.style.bottom = bottomIn(dialog);
    card.showPopover();
  }, [dialog]);

  const undo = () =>
    keepFocus(before.current, () => {
      undoToast();
      announce(t("undone"));
    });
  const onUndoKey = (event: KeyboardEvent) => {
    if (shortcutOf(event) !== "mod+z" || inField(event.target)) return;
    if (!toast.undo) return;
    event.preventDefault();
    undo();
  };
  useEffect(() => {
    addEventListener("keydown", onUndoKey);
    return () => removeEventListener("keydown", onUndoKey);
  });

  return (
    // Hovering and focusing only stop the clock; every action is a button inside. A page with a foot has two lines there.
    <section
      ref={ref}
      popover="manual"
      aria-label={t("messages")}
      onMouseEnter={stopToastClock}
      onMouseLeave={startToastClock}
      onFocus={({ currentTarget, relatedTarget }) => {
        stopToastClock();
        if (!currentTarget.contains(relatedTarget))
          before.current = relatedTarget;
      }}
      onBlur={startToastClock}
      className="toast raised fixed inset-x-2 top-auto bottom-[calc(5.5rem+env(safe-area-inset-bottom))] max-md:[body:has(main_.foot)_&]:bottom-[calc(7.75rem+env(safe-area-inset-bottom))] w-auto max-w-none p-0 min-[24rem]:inset-x-3 md:inset-x-4 md:bottom-6 md:mx-auto md:w-fit md:max-w-120"
    >
      <div className="flex min-h-14 items-center gap-1 py-1 pr-1 pl-3 min-[24rem]:pl-4">
        {isError && <Icon name="warning" />}
        <p className="min-w-0 flex-1 py-2 font-medium">{toast.text}</p>
        {toast.undo && (
          <button
            type="button"
            aria-keyshortcuts="Control+z Meta+z"
            onClick={undo}
            className="word word-main px-1"
          >
            {t("undo")}
          </button>
        )}
        <IconButton
          icon="close"
          label={t("dismiss")}
          onClick={() => keepFocus(before.current, closeToast)}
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
  const t = useT(messages);
  const language = useLanguage();
  // A dialog that opens later hides the card and stops its clock: it would lie on what somebody has just opened.
  const [born, setBorn] = useState({ id: toast?.id, host });
  if (toast && toast.id !== born.id) setBorn({ id: toast.id, host });
  const isHidden = Boolean(toast && host && host !== born.host);
  useEffect(() => {
    if (!isHidden) return;
    stopToastClock();
    return startToastClock;
  }, [isHidden]);
  const say = useEffectEvent(({ text, undo, tone }: Toast) => {
    const key = modKey(navigator.platform, language);
    const canPress = undo && matchMedia("(any-hover: hover)").matches;
    announce(
      canPress ? `${text} ${t("undoKey", { key })}` : text,
      tone === "error",
    );
  });
  // Here and not in the card, which appears again when a dialog closes.
  useEffect(() => {
    if (toast) say(toast);
  }, [toast]);
  if (host === undefined) return null;

  return createPortal(
    <>
      <LiveRegion />
      {toast && !isHidden && (
        <ToastCard key={toast.id} toast={toast} dialog={host} />
      )}
    </>,
    host ?? document.body,
  );
}
