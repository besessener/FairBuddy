"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { AppLink } from "../components/AppLink";
import { Button } from "../components/Button";
import { Icon } from "../components/Icon";
import { Slab } from "../components/Slab";
import { Value } from "../components/Value";
import { Dialog } from "../components/Dialog";
import { EmptyState } from "../components/EmptyState";
import { fitNumber } from "../components/fit";
import { FieldError, FieldFrame } from "../components/FieldFrame";
import { Foot } from "../components/Foot";
import { SelectField } from "../components/SelectField";
import { SkeletonRows } from "../components/SkeletonRows";
import { TextField } from "../components/TextField";
import { typedAmount } from "../features/editor/amountText";
import { CurrencyRows } from "../features/editor/CurrencyRows";
import { DraftOffer } from "../features/editor/DraftOffer";
import { DatePart, ExtraFields } from "../features/editor/ExtraFields";
import { messages as editorMessages } from "../features/editor/messages";
import { PayerRows } from "../features/editor/PayerRows";
import { RateLine } from "../features/editor/RateLine";
import { SplitRows } from "../features/editor/SplitRows";
import { sourceOf } from "../features/editor/source";
import { Suggestions } from "../features/editor/Suggestions";
import {
  type DraftApi,
  type DraftSource,
  focusField,
  useEntryDraft,
} from "../features/editor/useEntryDraft";
import { useHeldGroup, useSync } from "../hooks/data";
import { useFormat, useLanguage, useT } from "../hooks/i18n";
import type { Category, Group } from "../lib/client";
import { CATEGORIES, LIMITS } from "../lib/domain/limits";
import { peopleOf } from "../lib/forms/draft";
import { focusAmount } from "../lib/forms/focusAmount";
import { handedOver, handOver } from "../lib/forms/handoff";
import { categories, CATEGORY_EMOJI, common } from "../lib/i18n/messages";
import { modKey } from "../lib/keys";
import { openOverlay } from "../lib/navigate";
import { showToast } from "../lib/toast";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { Panel } from "./Desk";
import { DraftPicture } from "./DraftPicture";
import { takeKeys } from "./early";
import { focusRow, stayHere } from "./focus";
import { messages } from "./messages";
import { takePayer } from "./payer";
import { takePictures } from "./pictures";
import { useCommands } from "./useCommands";

const SEVERAL = "several";

function AmountRow({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(editorMessages);
  const c = useT(common);
  const format = useFormat();
  const [choosing, setChoosing] = useState(false);
  const { draft, problem, problemText } = api;
  const error = problem?.field === "amount" ? problemText : null;
  const close = () => setChoosing(false);
  const placeholder = format.plain(0, draft.currency);
  return (
    <div>
      <FieldFrame
        id="amount"
        label={t("amount")}
        hideLabel
        error={error ?? undefined}
      >
        <div className="flex items-end gap-4">
          <div className="@container min-w-0 flex-1">
            <input
              id="amount"
              name="amount"
              data-field="amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder={placeholder}
              value={draft.amount}
              style={fitNumber(draft.amount || placeholder, 3.75, 0.15)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "amount-error" : undefined}
              onChange={(event) =>
                api.set({ amount: typedAmount(event.target.value) })
              }
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.ctrlKey || event.metaKey) {
                  return;
                }
                event.preventDefault();
                // Still held from the link that led here: it must not go on to the title and save.
                if (event.repeat) return;
                // At once: the next key may already be the first letter.
                event.currentTarget.form
                  ?.querySelector<HTMLElement>("[name=title]")
                  ?.focus();
              }}
              className="block h-15 w-full bg-transparent text-number outline-none placeholder:font-bold"
            />
          </div>
          <Value
            aria-haspopup="dialog"
            onClick={() => setChoosing(true)}
            className="flex-none font-medium"
          >
            <span className="sr-only">
              {t("currencyOf", { name: format.currencyName(draft.currency) })}
            </span>
            {draft.currency}
          </Value>
        </div>
      </FieldFrame>
      <RateLine group={group} api={api} onOpen={() => setChoosing(true)} />
      {choosing && (
        <Dialog
          title={t("currency")}
          onClose={close}
          footer={
            <Slab icon="check" onClick={close}>
              {c("done")}
            </Slab>
          }
        >
          <CurrencyRows group={group} api={api} onDone={close} />
        </Dialog>
      )}
    </div>
  );
}

function WhatAndWho({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(editorMessages);
  const d = useT(messages);
  const c = useT(common);
  const category = useT(categories);
  const { draft, problem, problemText } = api;
  const errorOf = (field: "title" | "payers") =>
    problem?.field === field ? (problemText ?? undefined) : undefined;
  const { payers } = draft;
  const people = peopleOf(draft, group);
  const title = t(draft.kind === "refund" ? "titleBack" : "title");
  return (
    <>
      <div className="pointer-fine:[&_.word]:min-h-8">
        <div className="group/title flex items-start *:last:flex-1">
          <label className="focus-box relative flex h-12 flex-none items-center gap-1 border-b-2 border-ink pr-3 has-focus-visible:-outline-offset-3 group-has-[input:focus-visible]/title:[box-shadow:0_2px_var(--ink)]">
            <span
              aria-hidden="true"
              className="w-7 text-center text-[1.375rem] leading-none"
            >
              {CATEGORY_EMOJI[draft.category]}
            </span>
            <Icon name="down" size={16} />
            <select
              name="category"
              aria-label={d("category")}
              title={`${d("category")}: ${category(draft.category)}`}
              value={draft.category}
              onChange={(event) =>
                api.set({ category: event.target.value as Category })
              }
              className="absolute inset-0 size-full opacity-0"
            >
              {CATEGORIES.map((id) => (
                <option key={id} value={id}>
                  {CATEGORY_EMOJI[id]} {category(id)}
                </option>
              ))}
            </select>
          </label>
          <TextField
            label={title}
            hideLabel
            placeholder={title}
            look="line"
            name="title"
            data-field="title"
            autoComplete="off"
            maxLength={LIMITS.title}
            value={draft.title}
            error={errorOf("title")}
            onChange={(title) => api.set({ title })}
          />
        </div>
        <Suggestions group={group} api={api} />
      </div>
      <div className="values grid grid-cols-2 items-start gap-x-4 gap-y-3">
        <DatePart api={api} />
        <SelectField
          label={d(draft.kind === "refund" ? "receiver" : "payer")}
          name="payer"
          value={payers.by === "one" ? payers.member : SEVERAL}
          onChange={(member) =>
            api.set({
              payers:
                member === SEVERAL
                  ? {
                      by: "many",
                      amounts: {},
                      ...(payers.by === "one" && { rest: payers.member }),
                    }
                  : { by: "one", member },
            })
          }
          options={[
            ...people.map(({ id, name }) => ({
              value: id,
              label: id === group.me ? c("you") : name,
            })),
            { value: SEVERAL, label: t("several") },
          ]}
        />
      </div>

      {payers.by === "many" && (
        <div>
          <PayerRows group={group} api={api} />
          {errorOf("payers") && <Problem text={errorOf("payers")!} />}
        </div>
      )}
    </>
  );
}

function Problem({ text }: { text: string }) {
  return <FieldError text={text} isAlert />;
}

function Editor({
  group,
  url,
  onClose,
}: {
  group: Group;
  url: GroupUrl;
  onClose: () => void;
}) {
  const t = useT(editorMessages);
  const d = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const { mode, storage } = useSync();
  const key = url.edit ? url.e! : group.id;
  const [source] = useState<DraftSource>(() => ({
    entryId: url.edit ? url.e : undefined,
    copy: url.copy,
    payer: url.payer,
    preset: handedOver(key),
  }));
  const api = useEntryDraft(group, source);
  const [asking, setAsking] = useState<{ andNew: boolean } | null>(null);
  const isNew = !source.entryId;
  const mod = modKey(navigator.platform, useLanguage());

  const saveNow = async (options: {
    andNew?: boolean;
    allFuture?: boolean;
  }) => {
    setAsking(null);
    if (!(await api.save(options))) return;
    if (options.andNew) return focusField("amount");
    // Back on the list the saved row is what matters, not the details of it.
    stayHere();
    onClose();
    if (source.entryId) focusRow(source.entryId);
  };
  const save = (andNew: boolean) => {
    if (api.asksFuture && !api.resolved.problems.length) setAsking({ andNew });
    else void saveNow({ andNew });
  };
  const cancel = () => {
    const { draft } = api;
    api.discard();
    onClose();
    if (!api.dirty) return;
    showToast({
      text: d("draftGone"),
      undo: () => {
        handOver(key, draft);
        openOverlay(groupUrl({ ...url }));
      },
    });
  };

  useCommands({
    save: () => save(false),
    saveNew: isNew ? () => save(true) : undefined,
    // A copy makes room for an empty editor, which takes the focus by itself.
    new: isNew && !url.copy ? focusAmount : undefined,
  });

  const onPayer = useEffectEvent((member: string) => {
    api.set({ payers: { by: "one", member } });
    focusAmount();
  });
  useEffect(() => takePayer((member) => onPayer(member)), []);

  /** The picture that was dropped or pasted, and how many others came with it. */
  const [given, setGiven] = useState<{ others: number } | null>(null);
  const told = useRef(given);
  const { photoStatus } = api;
  const pick = useEffectEvent((picture: File, others: number) => {
    setGiven({ others });
    void api.pickPhoto(picture);
  });
  useEffect(() => takePictures((picture, others) => pick(picture, others)), []);
  const tell = useEffectEvent((others: number) => {
    if (photoStatus !== "idle")
      showToast({ text: d("photoFailed"), tone: "error" });
    else
      showToast({
        text: others ? d("onePicture", { count: others }) : d("photoAdded"),
      });
  });
  useEffect(() => {
    if (!given || photoStatus === "busy" || told.current === given) return;
    told.current = given;
    tell(given.others);
  }, [given, photoStatus]);
  const showsPicture =
    api.draft.photo !== null || (given !== null && photoStatus === "busy");

  const start = useEffectEvent(() => {
    const typed = takeKeys();
    if (typed) api.set({ amount: typedAmount(typed) });
    focusField("amount");
  });
  useEffect(() => start(), []);

  // In the demo nothing is kept anyway.
  const isAtRisk = api.dirty && storage === "memory" && mode !== "demo";
  useEffect(() => {
    if (!isAtRisk) return;
    const warn = (event: Event) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [isAtRisk]);

  return (
    <Panel
      title={t(isNew ? "new" : "editTitle")}
      onClose={onClose}
      footer={
        <Foot
          words={
            <>
              <Button onClick={cancel}>{c("cancel")}</Button>
              {isNew && (
                <Button
                  title={`(${mod}+Shift+Enter)`}
                  onClick={() => save(true)}
                >
                  {t("saveNew")}
                </Button>
              )}
            </>
          }
        >
          <Slab
            icon={isNew ? "plus" : "check"}
            title={`(${mod}+Enter)`}
            busy={api.isSaving}
            // It can still be pressed: that shows where it is missing.
            aria-disabled={!api.isSaving && api.missing ? true : undefined}
            onClick={() => save(false)}
          >
            {api.missing ??
              (isNew
                ? t("add", {
                    amount: format.money(
                      api.resolved.amount ?? 0,
                      api.draft.currency,
                    ),
                  })
                : t("saveChanges"))}
          </Slab>
        </Foot>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save(false);
        }}
        className="stack-4 [&_.tabs-small]:gap-3 [&_.tabs-small_.tab]:text-[0.9375rem]"
      >
        <DraftOffer group={group} api={api} />
        {showsPicture && <DraftPicture group={group} api={api} />}
        <AmountRow group={group} api={api} />
        <WhatAndWho group={group} api={api} />
        <section
          aria-label={t("split")}
          className="relative pointer-fine:[&_.min-h-14]:min-h-11"
        >
          <h3 className="text-meta font-medium">{t("split")}</h3>
          <SplitRows group={group} api={api} />
          {api.problem?.field === "split" && api.problemText && (
            <Problem text={api.problemText} />
          )}
        </section>
        <ExtraFields
          group={group}
          api={api}
          look="fields"
          hidesPhoto={showsPicture}
        />
        {/* Without a button that submits, Enter in a field would do nothing. */}
        <button type="submit" hidden />
      </form>
      {asking && (
        <Dialog
          size="ask"
          title={t("futureTitle")}
          onClose={() => setAsking(null)}
          footer={
            <Foot
              words={
                <Button
                  onClick={() => void saveNow({ ...asking, allFuture: true })}
                >
                  {t("allFuture")}
                </Button>
              }
            >
              <Slab onClick={() => void saveNow(asking)}>{t("onlyThis")}</Slab>
            </Foot>
          }
        >
          <p>{t("futureBody")}</p>
        </Dialog>
      )}
    </Panel>
  );
}

/** The editor needs its entry, and the copy its model, before it starts. */
export function EditorPanel(props: {
  group: Group;
  url: GroupUrl;
  onClose: () => void;
}) {
  const t = useT(editorMessages);
  const c = useT(common);
  const { group, url, onClose } = props;
  const { entries, complete } = useHeldGroup(group.id);
  const source = sourceOf(url, entries, complete);
  if (source === "ready") return <Editor {...props} />;
  return (
    <Panel title={t(url.edit ? "editTitle" : "new")} onClose={onClose}>
      {source === "gone" ? (
        <EmptyState title={t("notThere")}>
          <AppLink
            href={groupUrl(withoutOverlay(url))}
            overlay="replace"
            className="word word-main"
          >
            {c("back")}
          </AppLink>
        </EmptyState>
      ) : (
        <SkeletonRows rows={5} />
      )}
    </Panel>
  );
}
