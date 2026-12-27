"use client";

import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Foot } from "../../components/Foot";
import { Slab } from "../../components/Slab";
import { useT } from "../../hooks/translate";
import type { Others } from "./count";
import { messages } from "./messages";

/**
 * What a new password has not ended. It locks nobody out who has a passkey, so whoever had the old one may have added
 * one.
 */
export function PasswordChanged({
  count,
  isAlone,
  onShow,
  onClose,
}: Others & {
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
        count === 0 ? (
          <Slab data-focus-first onClick={onClose}>
            {t("goOn")}
          </Slab>
        ) : (
          <Foot words={<Button onClick={onClose}>{t("goOn")}</Button>}>
            <Slab data-focus-first onClick={onShow}>
              {t("show")}
            </Slab>
          </Foot>
        )
      }
    >
      <div className="stack-3">
        {!isAlone && <p>{t("othersMayStay")}</p>}
        {count !== 0 && (
          <>
            <p>{count === null ? t("mayHave") : t("alsoHave", { count })}</p>
            <p>{t("notSure")}</p>
          </>
        )}
      </div>
    </Dialog>
  );
}
