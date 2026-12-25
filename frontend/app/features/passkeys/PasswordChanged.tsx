"use client";

import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Foot } from "../../components/Foot";
import { Slab } from "../../components/Slab";
import { useT } from "../../hooks/translate";
import { messages } from "./messages";

/** A new password locks nobody out who has a passkey, so whoever had the old one may have added one. */
export function PasswordChanged({
  count,
  onShow,
  onClose,
}: {
  /** Null: nobody could tell. */
  count: number | null;
  /** On to the list of passkeys. */
  onShow: () => void;
  onClose: () => void;
}) {
  const t = useT(messages);
  return (
    <Dialog
      size="ask"
      title={t("passwordDone")}
      onClose={onClose}
      footer={
        <Foot words={<Button onClick={onClose}>{t("goOn")}</Button>}>
          <Slab data-focus-first onClick={onShow}>
            {t("show")}
          </Slab>
        </Foot>
      }
    >
      <div className="stack-3">
        <p>{count === null ? t("mayHave") : t("alsoHave", { count })}</p>
        <p>{t("notSure")}</p>
      </div>
    </Dialog>
  );
}
