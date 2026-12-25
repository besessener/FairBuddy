"use client";

import { useEffect, useState } from "react";

import { useLanguage } from "../hooks/language";
import {
  canReload,
  crashDetails,
  isChunkError,
  reloadOnce,
  reloadWhenOnline,
} from "../lib/update";

/** Own words and plain elements: every page loads this, and it has to work when much else does not. */
const TEXT = {
  en: {
    title: "Something went wrong",
    body: "Your data is safe.",
    reload: "Reload",
    copy: "Copy details",
    copied: "Copied",
    offline: "You're offline",
    connect: "Connect once to load this.",
  },
  de: {
    title: "Da ist etwas schiefgelaufen",
    body: "Deine Daten sind sicher.",
    reload: "Neu laden",
    copy: "Details kopieren",
    copied: "Kopiert",
    offline: "Du bist offline",
    connect: "Verbinde dich einmal, um das zu laden.",
  },
};

/** What stands in for a part of the page, or the whole page, that crashed. */
export function Crash({ error, page }: { error: unknown; page?: boolean }) {
  const Title = page ? "h1" : "p";
  const text = TEXT[useLanguage()];
  const [copied, setCopied] = useState(false);
  const isMissing = isChunkError(error) && !navigator.onLine;
  const [isReloading] = useState(
    () => isChunkError(error) && navigator.onLine && canReload(),
  );
  useEffect(() => {
    if (isReloading) reloadOnce();
  }, [isReloading]);
  useEffect(() => (isMissing ? reloadWhenOnline() : undefined), [isMissing]);

  const copy = () =>
    navigator.clipboard.writeText(crashDetails(error)).then(
      () => setCopied(true),
      () => setCopied(false),
    );

  if (isReloading) return null;
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-sm flex-col items-center px-4 py-10 text-center"
    >
      <Title className="text-title">
        {isMissing ? text.offline : text.title}
      </Title>
      <p className="mt-1.5 text-body text-muted-foreground">
        {isMissing ? text.connect : text.body}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => location.reload()}
          className="button button-primary"
        >
          {text.reload}
        </button>
        {!isMissing && (
          <button type="button" onClick={copy} className="button button-quiet">
            {copied ? text.copied : text.copy}
          </button>
        )}
      </div>
    </div>
  );
}
