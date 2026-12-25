"use client";

import { useSyncExternalStore } from "react";

import { useT } from "../hooks/translate";
import { common } from "../lib/i18n/messages";
import { Button } from "./Button";
import { messages } from "./error/messages";

function subscribe(listener: () => void): () => void {
  addEventListener("online", listener);
  addEventListener("offline", listener);
  return () => {
    removeEventListener("online", listener);
    removeEventListener("offline", listener);
  };
}

/** Something that could not be loaded. Without a connection it says so instead of `title`. */
export function ErrorBlock({
  title,
  onRetry,
  busy,
}: {
  title: string;
  onRetry?: () => void;
  busy?: boolean;
}) {
  const t = useT(common);
  const m = useT(messages);
  const isOffline = useSyncExternalStore(
    subscribe,
    () => !navigator.onLine,
    () => false,
  );
  return (
    <div role="alert" className="max-w-md py-8">
      <p className="text-head">{isOffline ? m("offline") : title}</p>
      {isOffline && <p className="mt-1.5 text-muted">{m("connect")}</p>}
      {onRetry && (
        <Button variant="main" onClick={onRetry} busy={busy} className="mt-3">
          {t("retry")}
        </Button>
      )}
    </div>
  );
}
