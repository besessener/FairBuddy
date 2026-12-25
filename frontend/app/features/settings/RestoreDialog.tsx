"use client";

import { useState } from "react";

import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { GroupMark } from "../../components/GroupMark";
import { useActions, useAppState } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { localDay } from "../activity/feed";
import { ApiError } from "../../lib/data/retry";
import {
  type Backup,
  importBackup,
  withFreshIds,
} from "../../lib/export/backup";
import { errorKey, errors } from "../../lib/i18n/errors";
import { common } from "../../lib/i18n/messages";
import { newProfile } from "../../lib/people";
import { showToast } from "../../lib/toast";
import { ProgressLine } from "./ProgressLine";
import { messages } from "./restore/messages";

/** Shows what is in a backup and adds it. Trying again goes on with the same copies. */
export function RestoreDialog({
  backup,
  onClose,
}: {
  backup: Backup;
  onClose: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const e = useT(errors);
  const format = useFormat();
  const { run } = useActions();
  const profile = useAppState((state) => state.profile);
  const { guard, blocked } = useOnlineOnly();
  const [copy] = useState(() => withFreshIds(backup));
  const [progress, setProgress] = useState<{ done: number; all: number }>();
  const [error, setError] = useState<string>();
  const count = copy.groups.length;

  const restore = async () => {
    setError(undefined);
    setProgress({ done: 0, all: 1 });
    try {
      await run(async (client) => {
        const [first] = copy.groups;
        if (!profile && first) {
          const { name } = first.group.me;
          await client.putProfile(newProfile(name, navigator.languages));
        }
        await importBackup(client, copy, (done, all) =>
          setProgress({ done, all }),
        );
      });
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
      title={t("title")}
      onClose={onClose}
      footer={
        count > 0 ? (
          <Button
            variant="primary"
            full
            data-focus-first
            busy={progress !== undefined}
            aria-disabled={blocked}
            onClick={() => guard(() => void restore())}
          >
            {t("restore", { count })}
          </Button>
        ) : (
          <Button full onClick={onClose}>
            {c("close")}
          </Button>
        )
      }
    >
      <p className="text-body">
        {count > 0
          ? t("from", {
              date: format.date(localDay(backup.exportedAt), "long"),
            })
          : t("empty")}
      </p>
      <ul className="mt-2 divide-y">
        {copy.groups.map(({ group, entries }) => (
          <li key={group.id} className="flex min-h-14 items-center gap-3 py-2">
            <GroupMark group={{ ...group, imageUrl: null }} />
            <span className="min-w-0 flex-1">
              <span className="block text-row wrap-anywhere">{group.name}</span>
              <span className="block text-small text-muted-foreground">
                {t("entries", { count: entries.length })}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {count > 0 && (
        <p className="mt-2 text-small text-muted-foreground">{t("spots")}</p>
      )}
      {progress && (
        <div className="mt-4 space-y-2">
          <ProgressLine label={t("progress")} {...progress} />
          <p className="text-small text-muted-foreground">{t("stay")}</p>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-4 text-body text-destructive">
          {error}
        </p>
      )}
    </Dialog>
  );
}
