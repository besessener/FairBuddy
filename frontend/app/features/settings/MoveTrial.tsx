"use client";

import { useState } from "react";

import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { GroupMark } from "../../components/GroupMark";
import { useActions, useTrialGroups } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { ApiError } from "../../lib/data/retry";
import { errorKey, errors } from "../../lib/i18n/errors";
import { showToast } from "../../lib/toast";
import { messages } from "./move/messages";
import { ProgressLine } from "./ProgressLine";

/** Moves the groups of the trial into the account. A second try goes on where the first one stopped. */
export function MoveTrial({
  onLater,
  onClose,
}: {
  onLater: () => void;
  onClose: () => void;
}) {
  const t = useT(messages);
  const e = useT(errors);
  const { moveTrialGroups } = useActions();
  const { guard, blocked } = useOnlineOnly();
  // While they move they leave the list; the dialog keeps saying what it is about.
  const waiting = useTrialGroups();
  const [groups] = useState(waiting);
  const [progress, setProgress] = useState<{ done: number; all: number }>();
  const [error, setError] = useState<string>();
  const count = groups.length;

  const move = async () => {
    setError(undefined);
    setProgress({ done: 0, all: 1 });
    try {
      await moveTrialGroups((done, all) => setProgress({ done, all }));
      onClose();
      showToast({ text: t("done", { count }) });
    } catch (reason) {
      const isLimit =
        reason instanceof ApiError && reason.code === "limit_reached";
      setError(isLimit ? e(errorKey(reason.code, reason.fields)) : t("failed"));
      setProgress(undefined);
    }
  };

  return (
    <Dialog
      title={t("title", { count })}
      onClose={progress ? onClose : onLater}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button aria-disabled={progress && true} onClick={onLater}>
            {t("later")}
          </Button>
          <Button
            variant="primary"
            data-focus-first
            busy={progress !== undefined}
            aria-disabled={blocked}
            onClick={() => guard(() => void move())}
          >
            {t("move")}
          </Button>
        </div>
      }
    >
      <p className="text-body">{t("body")}</p>
      <ul className="my-2 divide-y">
        {groups.map((group) => (
          <li key={group.id} className="flex min-h-14 items-center gap-3 py-2">
            <GroupMark group={group} />
            <span className="min-w-0 text-row wrap-anywhere">{group.name}</span>
          </li>
        ))}
      </ul>
      {progress ? (
        <div className="space-y-2">
          <ProgressLine label={t("progress")} {...progress} />
          <p className="text-small text-muted-foreground">{t("stay")}</p>
        </div>
      ) : (
        <p className="text-small text-muted-foreground">{t("entries")}</p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-body text-destructive">
          {error}
        </p>
      )}
    </Dialog>
  );
}
