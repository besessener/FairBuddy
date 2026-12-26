"use client";

import type { RefObject } from "react";

import { Button } from "../../components/Button";
import { Foot } from "../../components/Foot";
import { Slab } from "../../components/Slab";
import { useFormat, useT } from "../../hooks/i18n";
import { useOverlayFocus } from "../../hooks/screen";
import type { CurrencyCode } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import type { Payment, Question } from "./useQuestion";

/** Stands in place of the buttons until it is answered. */
export function Ask({
  question,
  currency,
  name,
  onYes,
  onNo,
}: {
  question: Question;
  currency: CurrencyCode;
  /** Who gets the money. */
  name: string;
  onYes: (payment: Payment) => void;
  onNo: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const amount = format.money(question.amount, currency);
  const isSent = question.about === "sent";
  const text = isSent
    ? t("didSend", { amount, name })
    : t("again", { amount, date: format.date(question.found.date, "long") });
  return (
    <div role="group" aria-label={text} className="foot">
      <Foot
        words={
          <>
            <p
              ref={useOverlayFocus()}
              tabIndex={-1}
              className="min-w-0 py-2 font-medium"
            >
              {text}
            </p>
            <Button onClick={onNo}>{isSent ? t("notYet") : c("cancel")}</Button>
          </>
        }
      >
        <Slab icon="check" onClick={() => onYes(question)}>
          {t(isSent ? "yesPaid" : "yesAgain")}
        </Slab>
      </Foot>
    </div>
  );
}

/** The money has changed hands, or somebody has to be reminded of it. */
export function MarkPaid({
  isEmpty,
  gets,
  onSave,
  remindButton,
  onRemind,
}: {
  isEmpty: boolean;
  /** The money comes to me. */
  gets: boolean;
  onSave: () => void;
  remindButton: RefObject<HTMLButtonElement | null>;
  /** Only when something is open. */
  onRemind?: (() => void) | undefined;
}) {
  const t = useT(messages);
  return (
    <Foot
      words={
        gets &&
        onRemind && (
          <Button ref={remindButton} onClick={onRemind}>
            {t("remind")}
          </Button>
        )
      }
    >
      <Slab icon="check" aria-disabled={isEmpty || undefined} onClick={onSave}>
        {t(isEmpty ? "noAmount" : gets ? "gotMoney" : "markPaid")}
      </Slab>
    </Foot>
  );
}
