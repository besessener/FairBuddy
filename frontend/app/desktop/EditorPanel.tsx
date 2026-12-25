"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "../components/Button";
import { Dialog } from "../components/Dialog";
import { FieldFrame } from "../components/FieldFrame";
import { Icon } from "../components/Icon";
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
import { Suggestions } from "../features/editor/Suggestions";
import {
  type DraftApi,
  type DraftSource,
  focusField,
  useEntryDraft,
} from "../features/editor/useEntryDraft";
import { useAppState, useSync } from "../hooks/data";
import { useFormat, useLanguage, useT } from "../hooks/i18n";
import type { Category, Group } from "../lib/client";
import { CATEGORIES, LIMITS } from "../lib/domain/limits";
import { peopleOf } from "../lib/forms/draft";
import { handedOver, handOver } from "../lib/forms/handoff";
import { categories, CATEGORY_EMOJI, common } from "../lib/i18n/messages";
import { modKey } from "../lib/keys";
import { openOverlay } from "../lib/navigate";
import { showToast } from "../lib/toast";
import { type GroupUrl, groupUrl } from "../lib/urls";
import { Panel } from "./Desk";
import { DraftPicture } from "./DraftPicture";
import { takeKeys } from "./early";
import { focusRow, stayHere } from "./focus";
import { SMALL_BUTTON } from "./looks";
import { messages } from "./messages";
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
  return (
    <div>
      <FieldFrame id="amount" label={t("amount")} error={error ?? undefined}>
        <div className="flex gap-2">
          <input
            id="amount"
            name="amount"
            data-field="amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder={format.plain(0, draft.currency)}
            value={draft.amount}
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
              // At once: the next key may already be the first letter.
              event.currentTarget.form
                ?.querySelector<HTMLElement>("[name=title]")
                ?.focus();
            }}
            className="field h-14 min-w-0 flex-1 text-right text-title-lg font-semibold tabular-nums"
          />
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => setChoosing(true)}
            className="inline-flex h-14 flex-none items-center gap-1 rounded-control border border-control-border bg-card px-3 font-semibold hover:bg-muted"
          >
            <span className="sr-only">
              {t("currencyOf", { name: format.currencyName(draft.currency) })}
            </span>
            {draft.currency}
            <Icon name="down" size={16} />
          </button>
        </div>
      </FieldFrame>
      <RateLine group={group} api={api} onOpen={() => setChoosing(true)} />
      {choosing && (
        <Dialog
          title={t("currency")}
          onClose={close}
          footer={
            <Button full onClick={close}>
              {c("done")}
            </Button>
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
  return (
    <>
      <div className="space-y-2">
        <TextField
          label={t(draft.kind === "refund" ? "titleBack" : "title")}
          name="title"
          data-field="title"
          autoComplete="off"
          maxLength={LIMITS.title}
          value={draft.title}
          error={errorOf("title")}
          onChange={(title) => api.set({ title })}
        />
        <Suggestions group={group} api={api} />
      </div>
      <div className="grid grid-cols-2 items-start gap-3">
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
      <SelectField
        label={d("category")}
        name="category"
        value={draft.category}
        onChange={(value) => api.set({ category: value as Category })}
        options={CATEGORIES.map((id) => ({
          value: id,
          label: `${CATEGORY_EMOJI[id]} ${category(id)}`,
        }))}
      />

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
  return (
    <p
      role="alert"
      className="mt-2 flex gap-1.5 text-small font-medium text-destructive"
    >
      <Icon name="warning" size={16} />
      {text}
    </p>
  );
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
  });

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
        <div className="flex flex-wrap gap-2 *:grow">
          <Button variant="quiet" className={SMALL_BUTTON} onClick={cancel}>
            {c("cancel")}
          </Button>
          {isNew && (
            <Button
              className={SMALL_BUTTON}
              title={`(${mod}+Shift+Enter)`}
              onClick={() => save(true)}
            >
              {t("saveNew")}
            </Button>
          )}
          <Button
            variant="primary"
            className={SMALL_BUTTON}
            title={`(${mod}+Enter)`}
            busy={api.isSaving}
            onClick={() => save(false)}
          >
            {c("save")}
          </Button>
        </div>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save(false);
        }}
        className="space-y-5 pointer-fine:[&_.chip]:min-h-9 pointer-fine:[&_.chip]:px-3 pointer-fine:[&_.field]:min-h-11 pointer-fine:[&_.field]:py-2"
      >
        <DraftOffer group={group} api={api} />
        {showsPicture && <DraftPicture group={group} api={api} />}
        <AmountRow group={group} api={api} />
        <WhatAndWho group={group} api={api} />
        <section aria-label={t("split")}>
          <h3 className="mb-2 text-small font-semibold">{t("split")}</h3>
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
        <Dialog title={t("futureTitle")} onClose={() => setAsking(null)}>
          <p className="mb-4 text-body">{t("futureBody")}</p>
          <div className="grid gap-3">
            <Button full onClick={() => void saveNow(asking)}>
              {t("onlyThis")}
            </Button>
            <Button
              full
              onClick={() => void saveNow({ ...asking, allFuture: true })}
            >
              {t("allFuture")}
            </Button>
          </div>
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
  const { group, url, onClose } = props;
  const needed = url.edit ? url.e : url.copy;
  const isThere = useAppState(
    (state) => !needed || Boolean(state.entries[group.id]?.[needed]),
  );
  if (isThere) return <Editor {...props} />;
  return (
    <Panel title={t(url.edit ? "editTitle" : "new")} onClose={onClose}>
      <SkeletonRows rows={5} />
    </Panel>
  );
}
