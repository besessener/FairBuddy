"use client";

import dynamic from "next/dynamic";
import {
  type FocusEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";

import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { Value } from "../../components/Value";
import { Slab } from "../../components/Slab";
import { EmptyState } from "../../components/EmptyState";
import { FieldError } from "../../components/FieldFrame";
import { EditorBones } from "../../components/SkeletonRows";
import { typeKey } from "../../features/editor/amountText";
import { AvatarStrip } from "../../features/editor/AvatarStrip";
import { DraftOffer } from "../../features/editor/DraftOffer";
import { ExtraFields } from "../../features/editor/ExtraFields";
import { messages } from "../../features/editor/messages";
import { sourceOf } from "../../features/editor/source";
import { Suggestions } from "../../features/editor/Suggestions";
import {
  type DraftApi,
  focusField,
  useEntryDraft,
} from "../../features/editor/useEntryDraft";
import { useSpoken } from "../../features/editor/useSpoken";
import { useGroup } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useIsTouch, useMedia } from "../../hooks/media";
import { useGroupUrl } from "../../hooks/screen";
import type { Group } from "../../lib/client";
import { LIMITS } from "../../lib/domain/limits";
import { participants, peopleOf, type Problem } from "../../lib/forms/draft";
import { handedOver } from "../../lib/forms/handoff";
import { categories, CATEGORY_EMOJI, common } from "../../lib/i18n/messages";
import { closeOverlay, isDirect, moveOverlay } from "../../lib/navigate";
import { closeToast, getToast } from "../../lib/toast";
import { type GroupUrl, groupUrl, withoutOverlay } from "../../lib/urls";
import { Bar } from "../Bar";
import { loadSheet } from "../loadEditor";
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

function Problems({ api, field }: { api: DraftApi; field: Problem["field"] }) {
  if (api.problem?.field !== field) return null;
  return (
    <FieldError id={`${field}-error`} text={api.problemText ?? ""} isAlert />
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
      <div className="flex gap-2 border-b-2 border-ink has-aria-invalid:border-error has-[input:focus-visible]:[box-shadow:0_2px_var(--ink)]">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={t("category", { name: names(category) })}
          title={names(category)}
          onClick={onCategory}
          className="flex min-w-11 flex-none items-center gap-1.5"
        >
          <span aria-hidden="true" className="text-[1.5rem] leading-none">
            {CATEGORY_EMOJI[category]}
          </span>
          <Icon name="down" size={16} />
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
          className="field-line field min-h-11 min-w-0 flex-1 border-0 focus-visible:[box-shadow:none] roomy:min-h-12"
        />
      </div>
      <Problems api={api} field="title" />
    </>
  );
}

/** More people than this are in the list of the split only. */
const MOST_FACES = 8;

/** Two values side by side, and below them everybody with their share, in the columns of the number pad. */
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
  const c = useT(common);
  const format = useFormat();
  const { draft, resolved, problem } = api;
  const { payers } = draft;
  const people = peopleOf(draft, group);
  const paying = people
    .filter(({ id }) =>
      payers.by === "one"
        ? payers.member === id
        : (resolved.payers[id] ?? 0) > 0,
    )
    .map(({ id, name }) => (id === group.me ? c("you") : name));

  const all = people.length;
  const isLarge = all > MOST_FACES;
  const count = participants(draft, group).length;
  const split = {
    // With many people nobody is shown here, so the words say that they can be chosen.
    equal: count === all && !isLarge ? "splitEqual" : "splitSome",
    shares: "splitShares",
    exact: "splitExact",
    percent: "splitPercent",
    items: "splitItems",
  } as const;
  const mine = resolved.shares[group.me];
  const half = (field: "payers" | "split") => ({
    "aria-haspopup": "dialog" as const,
    className: problem?.field === field ? "text-error" : "",
    onClick: () => onOpen(field),
  });
  return (
    <>
      <div className="grid grid-cols-2 gap-x-4 *:justify-self-start">
        <Value
          label={t(draft.kind === "refund" ? "backTo" : "paidBy")}
          {...half("payers")}
        >
          <span className="line-clamp-2 font-medium">
            {format.list(paying) || "…"}
          </span>
        </Value>
        <Value label={t("split")} {...half("split")}>
          <span className="line-clamp-2 font-medium">
            {t(split[draft.split.mode], { count, all: String(all) })}
          </span>
        </Value>
        {isLarge && mine !== undefined && (
          <p className="col-start-2 mb-3 text-meta text-muted figures">
            {c("you")} {format.money(mine, group.currency)}
          </p>
        )}
      </div>
      <Problems api={api} field="payers" />
      <Problems api={api} field="split" />
      {!isLarge && (
        <AvatarStrip
          group={group}
          api={api}
          onOpenSplit={() => onOpen("split")}
        />
      )}
    </>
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
  /** What the number pad has typed: nothing else says it. */
  const [padded, setPadded] = useState<string | null>(null);
  useSpoken(
    draft.amount === padded && resolved.amount !== null
      ? format.money(resolved.amount, draft.currency)
      : "",
  );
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
    // From the entry back to it, from a swiped row back to the list.
    if (url.edit && !isDirect())
      moveOverlay(groupUrl({ ...withoutOverlay(url), e: url.e }));
    else void closeOverlay(base);
  };
  const save = async (allFuture = false) => {
    if (await api.save({ allFuture })) void closeOverlay(base);
  };
  const onSave = () => {
    if (api.asksFuture && resolved.problems.length === 0) setSheet("future");
    else void save();
  };
  const onKey = (key: string, isTapped: boolean) => {
    const input = amount.current!;
    const { selectionStart, selectionEnd } = input;
    const typed = typeKey(
      draft.amount,
      { start: selectionStart ?? Infinity, end: selectionEnd ?? Infinity },
      key,
      draft.currency,
      separator,
    );
    // Whoever presses the keys one after the other with a keyboard stays on them.
    if (isTapped) input.focus({ preventScroll: true });
    if (!typed) return;
    setPadded(typed.text);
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

  const label = () => {
    if (api.missing) return api.missing;
    if (draft.stored) return t("saveChanges");
    return t("add", {
      amount: format.money(resolved.amount ?? 0, draft.currency),
    });
  };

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
      className="flex flex-1 flex-col"
    >
      <EditorBar
        group={group}
        api={api}
        onBack={leave}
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
          <DraftOffer group={group} api={api} />
        ) : (
          !draft.stored && (
            <div className="not-tall:hidden not-tall:group-focus-within/title:block">
              <Suggestions group={group} api={api} />
            </div>
          )
        )}
      </div>
      <div className="mt-2 roomy:mt-5">
        <WhoAndHow group={group} api={api} onOpen={setSheet} />
      </div>
      <div className="pb-3 roomy:mt-5">
        <ExtraFields group={group} api={api} look="words" />
        <Problems api={api} field="date" />
        <Problems api={api} field="note" />
      </div>

      <div
        ref={dock}
        className="bleed foot sticky bottom-0 z-10 mt-auto border-t bg-ground"
      >
        {hasPad && !isTyping && (
          <Keypad
            currency={draft.currency}
            onKey={onKey}
            onClear={() => api.set({ amount: "" })}
          />
        )}
        <Slab
          icon={draft.stored ? "check" : "plus"}
          busy={api.isSaving}
          // It can still be pressed: that shows where it is missing.
          aria-disabled={!api.isSaving && api.missing ? true : undefined}
          onClick={onSave}
        >
          {label()}
        </Slab>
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
  if (!group) return <EditorBones />;
  const id = url.edit ? url.e : url.copy;
  const source = sourceOf(url, entries, complete);
  if (source === "loading") return <EditorBones />;
  if (source === "gone") {
    const leave = () => void closeOverlay(groupUrl(withoutOverlay(url)));
    return (
      <>
        <Bar onBack={leave} />
        <EmptyState heading="h1" title={t("notThere")}>
          <Button variant="main" onClick={leave}>
            {c("back")}
          </Button>
        </EmptyState>
      </>
    );
  }
  return <Editor key={`${url.g} ${id}`} group={group} url={url} />;
}
