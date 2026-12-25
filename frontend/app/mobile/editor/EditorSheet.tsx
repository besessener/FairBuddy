"use client";

import { useEffect } from "react";

import { Button } from "../../components/Button";
import { FieldError } from "../../components/FieldFrame";
import { Foot } from "../../components/Foot";
import { Slab } from "../../components/Slab";
import { Dialog } from "../../components/Dialog";
import { CategoryRows } from "../../features/editor/CategoryRows";
import { CurrencyRows, RateFields } from "../../features/editor/CurrencyRows";
import { messages } from "../../features/editor/messages";
import { useReceipt } from "../../features/editor/PasteReceipt";
import { PayerRows } from "../../features/editor/PayerRows";
import { SplitRows } from "../../features/editor/SplitRows";
import { statusId, useStatus } from "../../features/editor/SplitStatus";
import { type DraftApi, focusField } from "../../features/editor/useEntryDraft";
import { useSpoken } from "../../features/editor/useSpoken";
import { useFormat, useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import type { Group } from "../../lib/client";
import { spreadRest } from "../../lib/forms/draft";
import { common } from "../../lib/i18n/messages";

export type Sheet =
  "payers" | "split" | "rate" | "currency" | "category" | "future";

interface Props {
  group: Group;
  api: DraftApi;
  onClose: () => void;
}

/** "Done", and whether it adds up. As long as it does not, a tap leads to where something is missing. */
function StatusSlab({
  group,
  api,
  of,
  onClose,
}: Props & { of: "split" | "payers" }) {
  const t = useT(messages);
  const c = useT(common);
  const { separator } = useFormat();
  const { draft, resolved } = api;
  const receipt = useReceipt(api);
  const { text, tone, isOpen, isSentence } = useStatus(group, api, of);
  const isSplit = of === "split";
  const isPasting = isSplit && receipt.isOpen;
  // It could be saved, but it is hardly what somebody wants, so it takes more words.
  const isWarning = tone === "wrong" && !isOpen;
  useSpoken(isPasting ? "" : text);

  const done = () => {
    if (isPasting) return void receipt.add();
    if (!isOpen) return onClose();
    announce(text, true);
    api.reject(of);
  };
  return (
    <>
      {isSplit && resolved.left > 0 && (
        <div className="border-t px-(--m)">
          <Button
            onClick={() =>
              api.set({ split: spreadRest(draft, group, separator).split })
            }
          >
            {t("rest")}
          </Button>
        </div>
      )}
      {isWarning && !isPasting && (
        <div className="border-t px-(--m) pt-1 pb-3">
          <FieldError id={statusId(of)} text={text} />
        </div>
      )}
      {/* One button for all of it, so that the focus stays on it. */}
      <Slab
        icon="check"
        onClick={done}
        className={
          isOpen && !isPasting
            ? "border-t bg-wash text-muted [&>svg]:hidden"
            : ""
        }
      >
        {isPasting ? (
          t("pasteAdd")
        ) : isSentence ? (
          <span id={statusId(of)} className="block text-body font-medium">
            {text}
          </span>
        ) : (
          <span className="flex items-center justify-between gap-4">
            {c("done")}
            {!isWarning && (
              <span
                id={statusId(of)}
                className={
                  tone === "plain"
                    ? "text-right text-meta font-normal"
                    : `text-right text-body font-medium ${isOpen ? "text-ink" : ""}`
                }
              >
                {text}
              </span>
            )}
          </span>
        )}
      </Slab>
    </>
  );
}

function SplitSheet(props: Props) {
  const t = useT(messages);
  const format = useFormat();
  const { api, onClose } = props;
  const { draft, resolved } = api;
  const receipt = useReceipt(api);
  return (
    <Dialog
      title={
        resolved.amount === null
          ? t("split")
          : t("splitTitle", {
              amount: format.money(resolved.amount, draft.currency),
            })
      }
      onClose={onClose}
      onBack={receipt.isOpen ? () => receipt.set(undefined) : undefined}
      footer={<StatusSlab {...props} of="split" />}
    >
      <SplitRows {...props} showsStatus={false} />
    </Dialog>
  );
}

function PayerSheet(props: Props) {
  const t = useT(messages);
  const { api, onClose } = props;
  return (
    <Dialog
      title={t(api.draft.kind === "refund" ? "whoGot" : "whoPaid")}
      onClose={onClose}
      footer={
        api.draft.payers.by === "many" && <StatusSlab {...props} of="payers" />
      }
    >
      <PayerRows {...props} showsStatus={false} onDone={onClose} />
    </Dialog>
  );
}

function RateSheet({ group, api, onClose }: Props) {
  const t = useT(messages);
  const c = useT(common);
  return (
    <Dialog
      title={t("rateTitle")}
      onClose={onClose}
      footer={
        <Slab icon="check" onClick={onClose}>
          {c("done")}
        </Slab>
      }
    >
      <RateFields group={group} api={api} />
    </Dialog>
  );
}

/** One of the sheets that open from the editor. They load together, before the first is needed. */
export function EditorSheet({
  sheet,
  onSave,
  ...props
}: Props & { sheet: Sheet; onSave: (allFuture: boolean) => void }) {
  const t = useT(messages);
  const { api, onClose } = props;
  const problem = api.problem?.field;
  // After a failed attempt to save, this is where the mistake is.
  useEffect(() => {
    if (problem === sheet) focusField(problem);
  }, [problem, sheet]);

  switch (sheet) {
    case "split":
      return <SplitSheet {...props} />;
    case "payers":
      return <PayerSheet {...props} />;
    case "currency":
      return (
        <Dialog title={t("currency")} onClose={onClose}>
          <CurrencyRows {...props} hasRate={false} onDone={onClose} />
        </Dialog>
      );
    case "rate":
      return <RateSheet {...props} />;
    case "category":
      return (
        <Dialog title={t("chooseCategory")} onClose={onClose}>
          <CategoryRows api={api} onDone={onClose} />
        </Dialog>
      );
    case "future":
      return (
        <Dialog
          size="ask"
          title={t("futureTitle")}
          onClose={onClose}
          footer={
            <Foot
              words={
                <Button onClick={() => onSave(true)}>{t("allFuture")}</Button>
              }
            >
              <Slab onClick={() => onSave(false)}>{t("onlyThis")}</Slab>
            </Foot>
          }
        >
          <p>{t("futureBody")}</p>
        </Dialog>
      );
  }
}
