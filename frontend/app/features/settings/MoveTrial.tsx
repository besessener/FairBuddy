"use client";

import { useState } from "react";

import { Foot } from "../../components/Foot";
import { Button } from "../../components/Button";
import { Slab } from "../../components/Slab";
import { Dialog } from "../../components/Dialog";
import { FormAlert } from "../../components/FormAlert";
import { GroupMark } from "../../components/GroupMark";
import { useActions, useTrialGroups } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { showToast } from "../../lib/toast";
import { useProblem } from "./leftOut/useProblem";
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
  const problem = useProblem();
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
      setError(problem(reason, groups) ?? t("failed"));
      setProgress(undefined);
    }
  };

  return (
    <Dialog
      size="ask"
      title={t("title", { count })}
      onClose={progress ? onClose : onLater}
      footer={
        <Foot
          words={
            <Button aria-disabled={progress && true} onClick={onLater}>
              {t("later")}
            </Button>
          }
        >
          <Slab
            data-focus-first
            busy={progress !== undefined}
            aria-disabled={blocked}
            onClick={() => guard(() => void move())}
          >
            {t("move")}
          </Slab>
        </Foot>
      }
    >
      <p>{t("body")}</p>
      <ul className="my-2 divide-y">
        {groups.map((group) => (
          <li key={group.id} className="flex min-h-15 items-center gap-3 py-2">
            <GroupMark group={group} />
            <span className="min-w-0 font-medium wrap-anywhere">
              {group.name}
            </span>
          </li>
        ))}
      </ul>
      {progress ? (
        <div className="stack-2">
          <ProgressLine label={t("progress")} {...progress} />
          <p className="text-meta text-muted">{t("stay")}</p>
        </div>
      ) : (
        <p className="text-meta text-muted">{t("entries")}</p>
      )}
      <div className="pt-4">
        <FormAlert text={error ?? null} />
      </div>
    </Dialog>
  );
}
