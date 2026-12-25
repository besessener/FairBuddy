"use client";

import { Button } from "../../components/Button";
import { useT } from "../../hooks/i18n";
import { useSend } from "../../hooks/send";
import type { Activity } from "../../lib/client";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";

/** Brings back what somebody deleted. */
export function Restore({
  activity,
  title,
}: {
  activity: Activity;
  title: string;
}) {
  const t = useT(messages);
  const { groupId, entry } = activity;
  const { send, isBusy } = useSend(groupId);
  if (!entry) return null;

  const restore = async (row: HTMLElement | null) => {
    let version = 0;
    const isBack = await send(async (client) => {
      ({ version } = (await client.restoreEntry(groupId, entry.id)).entry);
    });
    if (!isBack) return;
    // The button goes away.
    row?.focus({ preventScroll: true });
    showToast({
      text: t("restored", { title }),
      undo: () =>
        void send((client) => client.deleteEntry(groupId, entry.id, version)),
    });
  };
  return (
    <Button
      icon="undo"
      busy={isBusy}
      onClick={(event) => void restore(event.currentTarget.closest("li"))}
      className="min-h-11 px-4"
    >
      {t("restore")}
    </Button>
  );
}
