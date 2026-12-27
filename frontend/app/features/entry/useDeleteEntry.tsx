"use client";

import { type ReactNode, useState } from "react";

import { Foot } from "../../components/Foot";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { useSend } from "../../hooks/send";
import type { Entry, Group, Rule } from "../../lib/client";
import { haptic } from "../../lib/prefs";
import { showToast } from "../../lib/toast";
import { bringBack, canComeBack } from "../recurring/schedule";
import { messages } from "./messages";
import { useEntryWords } from "./words/useEntryWords";

/**
 * Deletes at once and offers Undo. Only for an entry of a rule it asks first; render `dialog` for that.
 * `done` runs when the entry is gone: whoever shows it leaves.
 */
export function useDeleteEntry(
  group: Group,
  done?: (() => void) | undefined,
): { remove: (entry: Entry) => void; dialog: ReactNode } {
  const t = useT(messages);
  const words = useEntryWords(group);
  const { deleteEntries } = useActions();
  const { guard } = useOnlineOnly();
  const { send, isBusy } = useSend(group.id);
  const [asked, setAsked] = useState<Entry | null>(null);

  const removeOne = (entry: Entry, rule: Rule | null) => {
    const { undo } = deleteEntries(group.id, [entry.id]);
    haptic("tap");
    const undoAll = () => {
      undo?.();
      if (rule) void send((client) => bringBack(client, group.id, rule));
    };
    const canUndo = undo && (!rule || canComeBack(rule, group));
    showToast({
      text: rule
        ? t("deletedAll", { title: words.title(entry) })
        : words.deleted(entry),
      undo: canUndo ? undoAll : undefined,
    });
    setAsked(null);
    done?.();
  };
  /** The rule first: if that fails, everything is still there. */
  const removeAll = async (entry: Entry) => {
    let gone: Rule | null = null;
    const isDone = await send(async (client) => {
      const rules = await client.listRules(group.id);
      const rule = rules.find(({ id }) => id === entry.ruleId);
      if (!rule || rule.status === "ended") return;
      await client.deleteRule(group.id, rule.id, rule.version);
      gone = rule;
    });
    if (isDone) removeOne(entry, gone);
  };

  return {
    remove: (entry) =>
      guard(() => {
        if (entry.ruleId) setAsked(entry);
        else removeOne(entry, null);
      }),
    dialog: asked && (
      <Dialog
        size="ask"
        title={t("repeatTitle")}
        onClose={() => setAsked(null)}
        footer={
          <Foot
            words={
              <>
                <Button variant="danger" onClick={() => removeOne(asked, null)}>
                  {t("onlyThis")}
                </Button>
                <Button
                  variant="danger"
                  busy={isBusy}
                  onClick={() => removeAll(asked)}
                >
                  {t("allFuture")}
                </Button>
              </>
            }
          />
        }
      >
        <p>{t("repeatBody")}</p>
      </Dialog>
    ),
  };
}
