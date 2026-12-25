"use client";

import { type ReactNode, useState } from "react";

import { useT } from "../hooks/i18n";
import { common } from "../lib/i18n/messages";
import { Button } from "./Button";
import { CheckRow } from "./CheckRow";
import { Dialog } from "./Dialog";
import { Foot } from "./Foot";
import { FormAlert } from "./FormAlert";
import { Slab } from "./Slab";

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
  /** Nothing is lost, so it is the slab and not a red word. */
  harmless?: boolean;
  busy?: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const t = useT(common);
  const [ticked, setTicked] = useState(false);
  const blocked = acknowledge !== undefined && !ticked;
  const yes = {
    busy,
    "aria-disabled": blocked || undefined,
    onClick: () => !blocked && onConfirm(),
  };

  return (
    <Dialog
      size="ask"
      title={title}
      onClose={onClose}
      footer={
        <Foot
          words={
            !harmless && (
              <>
                <Button data-focus-first onClick={onClose}>
                  {t("cancel")}
                </Button>
                <Button variant="danger" className="font-bold" {...yes}>
                  {confirm}
                </Button>
              </>
            )
          }
        >
          {harmless && (
            <Slab data-focus-first {...yes}>
              {confirm}
            </Slab>
          )}
        </Foot>
      }
    >
      <div className="stack-3">
        <div>{body}</div>
        {acknowledge && (
          <CheckRow label={acknowledge} checked={ticked} onChange={setTicked} />
        )}
        <FormAlert text={error ?? null} />
      </div>
    </Dialog>
  );
}
