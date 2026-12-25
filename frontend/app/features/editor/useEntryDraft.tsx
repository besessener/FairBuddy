"use client";

import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from "react";

import { useActions, useAppState, useSync } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group, MemberId, SplitMode } from "../../lib/client";
import {
  changesRule,
  type Draft,
  isChanged,
  percentText,
  type Problem,
  type Resolved,
  resolve,
} from "../../lib/forms/draft";
import { clearHandover } from "../../lib/forms/handoff";
import { markSaved } from "../../lib/forms/saved";
import { haptic } from "../../lib/haptics";
import { common } from "../../lib/i18n/messages";
import { sortEntries } from "../../lib/ledger";
import { rates } from "../../lib/rates";
import { showToast } from "../../lib/toast";
import {
  type DraftSource,
  Editor,
  type Outcome,
  type PhotoStatus,
  type RateStatus,
  type SaveOptions,
} from "./editor";
import { messages } from "./messages";
import { problemKey } from "./problems";
import { statusOf } from "./status";

export type { DraftSource } from "./editor";

export interface DraftApi {
  draft: Draft;
  resolved: Resolved;
  /** Saving or leaving would make a difference. */
  dirty: boolean;
  rateStatus: RateStatus;
  set(change: Partial<Draft>): void;
  setMode(mode: SplitMode): void;
  toggle(member: MemberId): void;
  /** Saves and returns true, or reports problems, moves focus and returns false. */
  save(options?: SaveOptions): Promise<boolean>;
  /** Forgets the draft. Leaving without it keeps the draft for the next time. */
  discard(): void;

  /** A draft from an earlier visit. `DraftOffer` asks what to do with it. */
  waiting: Draft | null;
  resume(): void;
  startNew(): void;
  /** What was wrong when somebody tried to save; gone with the next change. */
  problem: Problem | null;
  problemText: string | null;
  isSaving: boolean;
  photoStatus: PhotoStatus;
  pickPhoto(file: File): Promise<void>;
  retryRate(): void;
  /** Before saving, ask whether all future expenses of the rule change too. */
  asksFuture: boolean;
}

/** Still on the address of an editor: the page is only changing its layout. */
function isStillOpen(): boolean {
  const params = new URLSearchParams(location.search);
  return params.has("new") || params.has("edit");
}

/** The control of a field carries its `name` or `data-field`. One in an open dialog comes first. */
export function focusField(field: Problem["field"]): void {
  requestAnimationFrame(() => {
    const place = document.querySelector("dialog[open]") ?? document;
    place
      .querySelector<HTMLElement>(`[data-field="${field}"], [name="${field}"]`)
      ?.focus();
  });
}

function useSaveToast(group: Group) {
  const t = useT(messages);
  const format = useFormat();
  return (outcome: Extract<Outcome, { kind: "saved" }>, date: string) => {
    const { isNew, repeat, result, undo } = outcome;
    const money = (amount: number) => format.money(amount, group.currency);
    const text = () => {
      if (repeat?.isLater)
        return t("addedLater", { date: format.date(date, "long") });
      if (repeat) {
        const intervals = {
          week: t("intervalWeek"),
          month: t("intervalMonth"),
          year: t("intervalYear"),
        };
        return t("addedRepeat", { interval: intervals[repeat.every] });
      }
      if (!isNew) return t("changed");
      if (result.effect > 0)
        return t("added", { amount: money(result.effect) });
      return result.share > 0
        ? t("addedOwe", { amount: money(result.share) })
        : t("addedNone");
    };
    showToast({ text: text(), undo: undo ?? undefined });
  };
}

/**
 * The draft of a new or an existing entry. Give the component a `key` that changes with the source.
 * With `entryId`, render it only once that entry is there.
 */
export function useEntryDraft(group: Group, source: DraftSource): DraftApi {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const actions = useActions();
  const { online } = useSync();
  const held = useAppState((state) => state.entries[group.id]);
  const toastSaved = useSaveToast(group);

  const entries = sortEntries(Object.values(held ?? {}), "-date", group);
  const world = { group, entries, isOnline: online };
  const [editor] = useState(
    () =>
      new Editor(
        {
          separator: format.separator,
          rates,
          prepareImage: async (file) =>
            (await import("../../lib/image")).prepareImage(file, "receipt"),
          actions,
        },
        world,
        source,
      ),
  );
  useEffect(() => editor.setWorld(world));
  const state = useSyncExternalStore(
    editor.subscribe,
    editor.getState,
    editor.getState,
  );

  const stop = useEffectEvent(() => editor.stop(!isStillOpen()));
  useEffect(() => {
    clearHandover();
    void editor.start();
    const onHide = () => editor.stop(false);
    addEventListener("pagehide", onHide);
    return () => {
      removeEventListener("pagehide", onHide);
      stop();
    };
  }, [editor]);

  const { draft, problem } = state;
  const resolved = resolve(draft, group);

  const problemText = () => {
    if (!problem) return null;
    const key = problemKey(problem);
    if (key === "payersOpen" || key === "splitOpen") {
      const status = statusOf(
        key === "payersOpen" ? "exact" : draft.split.mode,
        key === "payersOpen" ? resolved.payersLeft : resolved.left,
      );
      const amount = status.isPercent
        ? t("percentOf", {
            number: percentText(status.amount, format.separator),
          })
        : format.money(status.amount, draft.currency);
      return t(key, {
        status: status.word === "fits" ? t("fits") : t(status.word, { amount }),
      });
    }
    const isUnpriced =
      draft.split.mode === "items" && problem.field === "split";
    return t(isUnpriced && key === "partUnreadable" ? "itemUnpriced" : key);
  };

  async function save(options?: SaveOptions): Promise<boolean> {
    const outcome = await editor.save(options);
    switch (outcome.kind) {
      case "saved":
        haptic("saved");
        markSaved(outcome.entryId);
        toastSaved(outcome, draft.date);
        return true;
      case "problem":
        haptic("rejected");
        focusField(outcome.problem.field);
        return false;
      case "offline":
        haptic("rejected");
        showToast({ text: c("needsConnection") });
        return false;
      case "failed":
        haptic("rejected");
        showToast({ text: t("notSaved"), tone: "error" });
        return false;
      case "busy":
        return false;
    }
  }

  return {
    draft,
    resolved,
    dirty: isChanged(draft, resolved),
    rateStatus: state.rateStatus,
    set: editor.set,
    setMode: editor.setMode,
    toggle: editor.toggle,
    save,
    discard: editor.discard,
    waiting: state.waiting,
    resume: editor.resume,
    startNew: editor.startNew,
    problem,
    problemText: problemText(),
    isSaving: state.isSaving,
    photoStatus: state.photoStatus,
    pickPhoto: editor.pickPhoto,
    retryRate: () => editor.loadRate(true),
    asksFuture: changesRule(draft, resolved),
  };
}
