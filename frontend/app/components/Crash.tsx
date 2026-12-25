"use client";

import { useEffect, useState } from "react";

import { useLanguage } from "../hooks/language";
import { crashDetails, isChunkError, reloadOnce } from "../lib/update";

/** Own words and plain elements: every page loads this, and it has to work when much else does not. */
const TEXT = {
  en: {
    title: "Something went wrong",
    body: "Your data is safe.",
    reload: "Reload",
    copy: "Copy details",
    copied: "Copied",
  },
  de: {
    title: "Da ist etwas schiefgelaufen",
    body: "Deine Daten sind sicher.",
    reload: "Neu laden",
    copy: "Details kopieren",
    copied: "Kopiert",
  },
};

/** What stands in for a part of the page, or the whole page, that crashed. */
export function Crash({ error }: { error: unknown }) {
  const text = TEXT[useLanguage()];
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (isChunkError(error)) reloadOnce();
  }, [error]);

  const copy = () =>
    navigator.clipboard.writeText(crashDetails(error)).then(
      () => setCopied(true),
      () => setCopied(false),
    );

  return (
    <div
      role="alert"
      className="mx-auto flex max-w-sm flex-col items-center px-4 py-10 text-center"
    >
      <p className="text-title">{text.title}</p>
      <p className="mt-1.5 text-body text-muted-foreground">{text.body}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => location.reload()}
          className="button button-primary"
        >
          {text.reload}
        </button>
        <button type="button" onClick={copy} className="button button-quiet">
          {copied ? text.copied : text.copy}
        </button>
      </div>
    </div>
  );
}
