"use client";

import { useT } from "../hooks/i18n";
import { common } from "../lib/i18n/messages";
import { Button } from "./Button";
import { Icon } from "./Icon";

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
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-sm flex-col items-center gap-4 px-4 py-10 text-center"
    >
      <span className="text-destructive">
        <Icon name="warning" size={24} />
      </span>
      <p className="text-body font-medium">{title}</p>
      {onRetry && (
        <Button onClick={onRetry} busy={busy} icon="repeat">
          {t("retry")}
        </Button>
      )}
    </div>
  );
}
