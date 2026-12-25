"use client";

import { useSyncExternalStore } from "react";

import { useT } from "../hooks/translate";
import { common } from "../lib/i18n/messages";
import { Button } from "./Button";
import { messages } from "./error/messages";
import { Icon } from "./Icon";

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
    <div
      role="alert"
      className="mx-auto flex max-w-sm flex-col items-center gap-4 px-4 py-10 text-center"
    >
      <span className={isOffline ? "" : "text-destructive"}>
        <Icon name={isOffline ? "offline" : "warning"} size={24} />
      </span>
      <div className="text-body">
        <p className="font-medium">{isOffline ? m("offline") : title}</p>
        {isOffline && <p className="text-muted-foreground">{m("connect")}</p>}
      </div>
      {onRetry && (
        <Button onClick={onRetry} busy={busy} icon="repeat">
          {t("retry")}
        </Button>
      )}
    </div>
  );
}
