"use client";

import dynamic from "next/dynamic";
import {
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";

import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { SkeletonRows } from "../../components/SkeletonRows";
import { typeKey } from "../../features/editor/amountText";
import { AvatarStrip } from "../../features/editor/AvatarStrip";
import { DraftOffer } from "../../features/editor/DraftOffer";
import { ExtraFields } from "../../features/editor/ExtraFields";
import { messages } from "../../features/editor/messages";
import { Suggestions } from "../../features/editor/Suggestions";
import {
  type DraftApi,
  focusField,
  useEntryDraft,
} from "../../features/editor/useEntryDraft";
import { useGroup } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useIsTouch, useMedia } from "../../hooks/media";
import { useGroupUrl } from "../../hooks/screen";
import type { Group } from "../../lib/client";
import { LIMITS } from "../../lib/domain/limits";
import { participants, peopleOf, type Problem } from "../../lib/forms/draft";
import { handedOver } from "../../lib/forms/handoff";
import { categories, CATEGORY_EMOJI, common } from "../../lib/i18n/messages";
import { closeOverlay, moveOverlay } from "../../lib/navigate";
import { closeToast, getToast } from "../../lib/toast";
import { type GroupUrl, groupUrl, withoutOverlay } from "../../lib/urls";
import { loadSheet } from "../preload";
import { AmountField } from "./AmountField";
import { EditorBar } from "./EditorBar";
import type { Sheet } from "./EditorSheet";
import { hiddenBelow, isTextField } from "./keyboard";
import { Keypad } from "./Keypad";

const EditorSheet = dynamic(
  () => loadSheet().then((module) => module.EditorSheet),
  { ssr: false },
);

const SHEET_OF: Partial<Record<Problem["field"], Sheet>> = {
  split: "split",
  payers: "payers",
  rate: "rate",
};

/** Keeps the dock above the keyboard where the browser lays it over the page. */
function useDockAboveKeyboard() {
  const dock = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = window.visualViewport;
    const update = () => {
      const hidden = hiddenBelow(innerHeight, view);
      dock.current!.style.translate = hidden ? `0 -${hidden}px` : "";
    };
    view?.addEventListener("resize", update);
    view?.addEventListener("scroll", update);
    return () => {
      view?.removeEventListener("resize", update);
      view?.removeEventListener("scroll", update);
    };
  }, []);
  return dock;
}

function FieldError({
  api,
  field,
}: {
  api: DraftApi;
  field: Problem["field"];
}) {
  if (api.problem?.field !== field) return null;
  return (
    <p
      id={`${field}-error`}
      role="alert"
      className="mt-1.5 flex gap-1.5 text-small font-medium text-destructive"
    >
      <span className="pt-0.5">
        <Icon name="warning" size={16} />
      </span>
      {api.problemText}
    </p>
  );
}

function TitleField({
  api,
  onCategory,
  onSave,
}: {
  api: DraftApi;
  onCategory: () => void;
  onSave: () => void;
}) {
  const t = useT(messages);
  const names = useT(categories);
  const { title, category, kind } = api.draft;
  const label = t(kind === "refund" ? "titleBack" : "title");
  const isWrong = api.problem?.field === "title";
  return (
    <>
      <div className="flex gap-2">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={t("category", { name: names(category) })}
          title={names(category)}
          onClick={onCategory}
          className="pressable grid w-13 flex-none place-items-center rounded-control border border-control-border bg-card text-[1.5rem] leading-none"
        >
          <span aria-hidden="true">{CATEGORY_EMOJI[category]}</span>
        </button>
        <input
          data-field="title"
          aria-label={label}
          aria-invalid={isWrong || undefined}
          aria-describedby={isWrong ? "title-error" : undefined}
          placeholder={label}
          value={title}
          maxLength={LIMITS.title}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(event) => api.set({ title: event.target.value })}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            onSave();
          }}
          className="field min-h-12 min-w-0 flex-1 text-[1.0625rem] font-medium [@media(height>=46.25rem)]:min-h-13"
        />
      </div>
      <FieldError api={api} field="title" />
    </>
  );
}

function Choice({
  children,
  isWrong,
  onClick,
}: {
  children: ReactNode;
  isWrong: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className={`pressable flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-control border bg-card px-3 py-1.5 text-left text-small font-semibold [@media(height>=46.25rem)]:min-h-13 ${isWrong ? "border-destructive inset-ring-1 inset-ring-destructive" : "border-control-border"}`}
    >
      {children}
      <span className="ml-auto text-muted-foreground">
        <Icon name="down" size={16} />
      </span>
    </button>
  );
}

function WhoAndHow({
  group,
  api,
  onOpen,
}: {
  group: Group;
  api: DraftApi;
  onOpen: (sheet: Sheet) => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const { draft, resolved, problem } = api;
  const people = peopleOf(draft, group);
  const { mode } = draft.split;
  const payers = people.filter((member) =>
    draft.payers.by === "one"
      ? draft.payers.member === member.id
      : (resolved.payers[member.id] ?? 0) > 0,
  );
  const isBack = draft.kind === "refund";
  const nameOf = ({ id, name }: { id: string; name: string }) =>
    id === group.me ? t(isBack ? "youBack" : "youToo") : name;
  const [payer] = payers;
  const names = format.list(payers.map(nameOf)) || "…";
  const paidBy = () => {
    if (payers.length === 1 && payer?.id === group.me)
      return t(isBack ? "backToYou" : "paidByYou");
    if (isBack) return t("backTo", { names });
    return t(payers.length === 1 ? "paidBy" : "paidBySeveral", { names });
  };

  const count = participants(draft, group).length;
  const split = {
    equal:
      count === people.length
        ? t("splitEqual")
        : t("splitSome", { count, all: String(people.length) }),
    shares: t("splitShares"),
    exact: t("splitExact"),
    percent: t("splitPercent"),
    items: t("splitItems"),
  };
  return (
    <div className="flex gap-2">
      <Choice
        isWrong={problem?.field === "payers"}
        onClick={() => onOpen("payers")}
      >
        {payers.length === 1 && payer && <Avatar {...payer} size={28} />}
        <span className="line-clamp-2 min-w-0 break-words">{paidBy()}</span>
      </Choice>
      <Choice
        isWrong={problem?.field === "split"}
        onClick={() => onOpen("split")}
      >
        <span className="line-clamp-2 min-w-0 break-words">{split[mode]}</span>
      </Choice>
    </div>
  );
}

function Editor({ group, url }: { group: Group; url: GroupUrl }) {
  const t = useT(messages);
  const format = useFormat();
  const { separator } = format;
  const api = useEntryDraft(
    group,
    url.edit
      ? { entryId: url.e, preset: handedOver(url.e!) }
      : { copy: url.copy, payer: url.payer, preset: handedOver(group.id) },
  );
  const { draft, resolved, problem } = api;
  const amount = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const dock = useDockAboveKeyboard();
  const hasRoom = useMedia("(min-height: 30rem)");
  const isTouch = useIsTouch();
  const hasPad = hasRoom && isTouch;
  const [isTyping, setIsTyping] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [seen, setSeen] = useState<Problem | null>(null);
  if (problem !== seen) {
    setSeen(problem);
    const target = problem && SHEET_OF[problem.field];
    if (target) setSheet(target);
  }

  useEffect(() => void loadSheet(), []);
  // After a key of the number pad, the caret stands behind what it typed.
  useEffect(() => {
    if (caret.current === null) return;
    amount.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [draft.amount]);

  const base = groupUrl(withoutOverlay(url));
  const leave = () => {
    if (url.edit) moveOverlay(groupUrl({ ...withoutOverlay(url), e: url.e }));
    else void closeOverlay(base);
  };
  const save = async (allFuture = false) => {
    if (await api.save({ allFuture })) void closeOverlay(base);
  };
  const onSave = () => {
    if (api.asksFuture && resolved.problems.length === 0) setSheet("future");
    else void save();
  };
  const onKey = (key: string) => {
    const input = amount.current!;
    const { selectionStart, selectionEnd } = input;
    const typed = typeKey(
      draft.amount,
      { start: selectionStart ?? Infinity, end: selectionEnd ?? Infinity },
      key,
      draft.currency,
      separator,
    );
    if (document.activeElement !== input) input.focus({ preventScroll: true });
    if (!typed) return;
    caret.current = typed.caret;
    api.set({ amount: typed.text });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // An open sheet looks after itself.
    if (sheet || event.nativeEvent.isComposing) return;
    if (event.key === "Escape") return leave();
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    onSave();
  };
  const onFocus = ({ target }: FocusEvent) =>
    setIsTyping(isTextField(target) && target !== amount.current);
  // While somebody types, leaving the field moves what is below it. The focus waits for the click, or the finger would miss.
  const pressed = (target: EventTarget) =>
    isTyping && !isTextField(target)
      ? (target as Element).closest<HTMLElement>("button, input, label")
      : null;

  const label = draft.stored
    ? t("saveChanges")
    : resolved.amount === null
      ? t("addPlain")
      : t("add", { amount: format.money(resolved.amount, draft.currency) });

  return (
    // Only listens to what comes up from the fields.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onKeyDown={onKeyDown}
      onMouseDown={(event) => {
        if (pressed(event.target)) event.preventDefault();
      }}
      onClickCapture={(event) =>
        pressed(event.target)?.focus({ preventScroll: true })
      }
      onFocus={onFocus}
      onBlur={() => setIsTyping(false)}
      className={hasPad ? "pb-[14rem]" : "pb-4"}
    >
      <EditorBar
        group={group}
        api={api}
        onClose={leave}
        onCurrency={() => setSheet("currency")}
      />
      <AmountField
        group={group}
        api={api}
        input={amount}
        hasPad={hasPad}
        onEnter={() => focusField("title")}
        onRate={() => setSheet("rate")}
      />
      <div className="group/title">
        <TitleField
          api={api}
          onCategory={() => setSheet("category")}
          onSave={onSave}
        />
        {api.waiting ? (
          <div className="mt-2">
            <DraftOffer group={group} api={api} />
          </div>
        ) : (
          !draft.stored && (
            <div className="mt-2 min-h-11 [@media(height<46.25rem)]:hidden [@media(height<46.25rem)]:group-focus-within/title:block">
              <Suggestions group={group} api={api} />
            </div>
          )
        )}
      </div>
      <div className="mt-2">
        <WhoAndHow group={group} api={api} onOpen={setSheet} />
        <FieldError api={api} field="payers" />
        <FieldError api={api} field="split" />
      </div>
      <div className="mt-1">
        <AvatarStrip
          group={group}
          api={api}
          onOpenSplit={() => setSheet("split")}
        />
      </div>
      <div className="mt-1.5">
        <ExtraFields group={group} api={api} look="chips" />
        <FieldError api={api} field="date" />
        <FieldError api={api} field="note" />
      </div>

      <div
        ref={dock}
        className={`${
          hasRoom
            ? "fixed inset-x-0 bottom-0 md:left-18"
            : "sticky bottom-0 -mx-4 mt-4 md:-mx-6"
        } z-10 border-t bg-muted px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]`}
      >
        <div className="mx-auto max-w-120">
          {hasPad && !isTyping && (
            <Keypad
              currency={draft.currency}
              onKey={onKey}
              onClear={() => api.set({ amount: "" })}
            />
          )}
          <Button variant="primary" full busy={api.isSaving} onClick={onSave}>
            {label}
          </Button>
        </div>
      </div>

      {sheet && (
        <EditorSheet
          sheet={sheet}
          group={group}
          api={api}
          onClose={() => setSheet(null)}
          onSave={(allFuture) => {
            setSheet(null);
            void save(allFuture);
          }}
        />
      )}
    </div>
  );
}

/** A new expense, a copy of one, or changing one. The list below stays as it was. */
export function EditorScreen() {
  const t = useT(messages);
  const c = useT(common);
  const url = useGroupUrl()!;
  const { group, entries, complete } = useGroup(url.g);
  useEffect(() => {
    // News about the last entry would lie on the keys. An error stays.
    if (getToast()?.tone === "info") closeToast();
  }, []);
  if (!group) return <SkeletonRows rows={6} />;
  const id = url.edit ? url.e : url.copy;
  const isThere =
    !id || entries.some((entry) => entry.id === id && entry.kind !== "payment");
  if (!isThere && !complete) return <SkeletonRows rows={6} />;
  if (!isThere && url.edit)
    return (
      <EmptyState heading="h1" title={t("notThere")}>
        <Button
          onClick={() => void closeOverlay(groupUrl(withoutOverlay(url)))}
        >
          {c("back")}
        </Button>
      </EmptyState>
    );
  return <Editor key={`${url.g} ${id}`} group={group} url={url} />;
}
