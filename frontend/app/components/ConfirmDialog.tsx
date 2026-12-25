"use client";

import { type ReactNode, useState } from "react";

import { useT } from "../hooks/i18n";
import { common } from "../lib/i18n/messages";
import { Button } from "./Button";
import { CheckRow } from "./CheckRow";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

export function ConfirmDialog({
  title,
  body,
  confirm,
  acknowledge,
  harmless = false,
  busy = false,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  body: ReactNode;
  confirm: string;
  /** A check that has to be ticked first. */
  acknowledge?: string;
  /** Nothing is lost, so the button is not red. */
  harmless?: boolean;
  busy?: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useT(common);
  const [ticked, setTicked] = useState(false);
  const blocked = acknowledge !== undefined && !ticked;

  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button data-focus-first onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            variant={harmless ? "primary" : "destructive"}
            busy={busy}
            aria-disabled={blocked || undefined}
            onClick={() => !blocked && onConfirm()}
          >
            {confirm}
          </Button>
        </div>
      }
    >
      <div className="space-y-3 text-body">
        <div>{body}</div>
        {acknowledge && (
          <CheckRow label={acknowledge} checked={ticked} onChange={setTicked} />
        )}
        {error && (
          <p role="alert" className="flex gap-2 text-destructive">
            <span className="pt-0.5">
              <Icon name="warning" />
            </span>
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
