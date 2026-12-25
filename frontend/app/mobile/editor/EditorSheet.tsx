"use client";

import { useEffect } from "react";

import { Button } from "../../components/Button";
import { Slab } from "../../components/Slab";
import { Dialog } from "../../components/Dialog";
import { CategoryRows } from "../../features/editor/CategoryRows";
import { CurrencyRows, RateFields } from "../../features/editor/CurrencyRows";
import { messages } from "../../features/editor/messages";
import { useReceipt } from "../../features/editor/PasteReceipt";
import { PayerRows } from "../../features/editor/PayerRows";
import { SplitRows } from "../../features/editor/SplitRows";
import { SplitStatus, useStatus } from "../../features/editor/SplitStatus";
import { type DraftApi, focusField } from "../../features/editor/useEntryDraft";
import { useFormat, useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import type { Group } from "../../lib/client";
import { common } from "../../lib/i18n/messages";

export type Sheet =
  "payers" | "split" | "rate" | "currency" | "category" | "future";

interface Props {
  group: Group;
  api: DraftApi;
  onClose: () => void;
}

function SplitSheet({ group, api, onClose }: Props) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const { draft, resolved } = api;
  const status = useStatus(group, api, "split");
  const receipt = useReceipt(api);
  const done = () => {
    if (receipt.isOpen) return void receipt.add();
    if (!status.isOpen) return onClose();
    announce(status.text, true);
    api.reject("split");
  };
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
      footer={
        <>
          {!receipt.isOpen && (
            <div className="border-t px-(--m)">
              <SplitStatus group={group} api={api} />
            </div>
          )}
          {/* One button for both, so that the focus stays on it. */}
          <Slab icon="check" onClick={done}>
            {receipt.isOpen ? t("pasteAdd") : c("done")}
          </Slab>
        </>
      }
    >
      <SplitRows group={group} api={api} showsStatus={false} />
    </Dialog>
  );
}

function PayerSheet({ group, api, onClose }: Props) {
  const t = useT(messages);
  const c = useT(common);
  const isMany = api.draft.payers.by === "many";
  const { text, isOpen } = useStatus(group, api, "payers");
  const done = () => {
    if (!isOpen) return onClose();
    announce(text, true);
    api.reject("payers");
  };
  return (
    <Dialog
      title={t(api.draft.kind === "refund" ? "whoGot" : "whoPaid")}
      onClose={onClose}
      footer={
        isMany && (
          <Slab icon="check" onClick={done}>
            {c("done")}
          </Slab>
        )
      }
    >
      <PayerRows group={group} api={api} onDone={onClose} />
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
          title={t("futureTitle")}
          onClose={onClose}
          footer={
            <>
              <div className="px-(--m) pb-2">
                <Button onClick={() => onSave(true)}>{t("allFuture")}</Button>
              </div>
              <Slab onClick={() => onSave(false)}>{t("onlyThis")}</Slab>
            </>
          }
        >
          <p>{t("futureBody")}</p>
        </Dialog>
      );
  }
}
