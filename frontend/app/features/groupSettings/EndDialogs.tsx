"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useActions, useHome } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useGo } from "../../hooks/screen";
import type { ApiClient, Group } from "../../lib/client";
import { ApiError } from "../../lib/data/retry";
import { errorKey, errors } from "../../lib/i18n/errors";
import { closeLayers } from "../../lib/navigate";
import { showToast } from "../../lib/toast";
import { groupsUrl } from "../../lib/urls";
import { isLastAccount } from "./members";
import { messages } from "./messages";
import { useExport } from "./useExport";

interface Props {
  group: Group;
  onClose: () => void;
}

/** `useGo` does not wait for the next page, and its code may still have to load. */
async function whenGone(path: string): Promise<void> {
  for (let tries = 0; tries < 50 && location.pathname === path; tries += 1)
    await new Promise((resolve) => setTimeout(resolve, 40));
}

/** Closes the dialog and shows the list of groups, where somebody may be already. */
async function showList(go: (url: string) => Promise<void>): Promise<void> {
  const path = location.pathname;
  const list = groupsUrl();
  if (path === new URL(list, location.href).pathname) return closeLayers();
  await go(list);
  await whenGone(path);
}

/** Ends something and goes to the list of groups. */
function useEnd() {
  const e = useT(errors);
  const go = useGo();
  const { run } = useActions();
  const { retry } = useHome();
  // The list of groups may be older than what the others have done, and what is asked here depends on it.
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string>();
  const read = useEffectEvent(retry);
  useEffect(() => {
    void read().finally(() => setBusy(false));
  }, []);
  return {
    busy,
    error,
    async end(call: (client: ApiClient) => Promise<unknown>, done: () => void) {
      setBusy(true);
      try {
        await run(async (client) => {
          await call(client);
          // Before the data is refreshed, or this page would say that the group is gone.
          await showList(go);
        });
        done();
      } catch (reason) {
        setError(
          e(errorKey(reason instanceof ApiError ? reason.code : "internal")),
        );
        // Somebody may have changed the group in this moment; the next try is for what it is now.
        await retry();
        setBusy(false);
      }
    },
  };
}

function LeaveDialog({ group, onClose }: Props) {
  const t = useT(messages);
  const format = useFormat();
  const { busy, error, end } = useEnd();
  const exporting = useExport(group);
  const isLast = isLastAccount(group);
  const balance = group.members.find(({ id }) => id === group.me)?.balance ?? 0;
  const amount = format.money(Math.abs(balance), group.currency);

  const body = isLast ? (
    <>
      <p>{t("leaveLast")}</p>
      <Button
        icon="download"
        className="mt-4"
        busy={exporting.busy === "backup"}
        onClick={() => void exporting.saveCopy()}
      >
        {t("exportFirst")}
      </Button>
    </>
  ) : balance === 0 ? (
    t("leaveEven")
  ) : (
    t(balance < 0 ? "leaveOwes" : "leaveBack", { amount })
  );

  return (
    <ConfirmDialog
      title={t("leaveTitle", { group: group.name })}
      body={body}
      confirm={t("leave")}
      busy={busy}
      error={error}
      onConfirm={() =>
        void end(
          (client) => client.removeMember(group.id, group.me),
          () => showToast({ text: t("youLeft", { group: group.name }) }),
        )
      }
      onClose={onClose}
    />
  );
}

function DeleteDialog({ group, onClose }: Props) {
  const t = useT(messages);
  const e = useT(errors);
  const { run } = useActions();
  const { busy, error, end } = useEnd();

  const restore = () =>
    run((client) => client.restoreGroup(group.id), group.id).catch(() =>
      showToast({ text: e("failed"), tone: "error" }),
    );

  return (
    <ConfirmDialog
      title={t("deleteTitle", { group: group.name })}
      body={
        group.entryCount === 0
          ? t("deleteEmpty")
          : t("deleteBody", { count: group.entryCount })
      }
      confirm={t("delete")}
      busy={busy}
      error={error}
      onConfirm={() =>
        void end(
          (client) => client.deleteGroup(group.id, group.version),
          () =>
            showToast({
              text: t("deleted", { group: group.name }),
              undo: () => void restore(),
            }),
        )
      }
      onClose={onClose}
    />
  );
}

/** One part for both, so that there is one file to load. */
export function EndDialogs({
  end,
  ...props
}: Props & { end: "leave" | "delete" }) {
  return end === "delete" ? (
    <DeleteDialog {...props} />
  ) : (
    <LeaveDialog {...props} />
  );
}
