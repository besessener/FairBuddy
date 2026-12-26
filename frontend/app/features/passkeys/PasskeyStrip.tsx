"use client";

import { useState } from "react";

import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useT } from "../../hooks/translate";
import { passkeysOf } from "../../lib/auth/passkey";
import { session } from "../../lib/auth/session";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";
import { useAddPasskey } from "./useAddPasskey";

/** One quiet offer on the home page, after somebody has typed a password. */
export function PasskeyStrip({
  onDone,
}: {
  onDone: (declined: boolean) => void;
}) {
  const t = useT(messages);
  const leave = (declined: boolean) => {
    // The buttons go away.
    document
      .querySelector<HTMLElement>("main h1")
      ?.focus({ preventScroll: true });
    onDone(declined);
  };
  const [passkeys] = useState(() => passkeysOf(session!));
  const { add, isBusy, error, question } = useAddPasskey(
    session!,
    passkeys,
    (text) => {
      showToast({ text });
      leave(false);
    },
  );
  return (
    <section aria-label={t("title")} className="bleed bg-wash px-(--m) pt-3">
      <p>{t("offer")}</p>
      <p className="text-meta text-muted">{t("ownDevice")}</p>
      <FormAlert text={error} />
      <div className="flex flex-wrap gap-x-6">
        <Button variant="main" busy={isBusy} onClick={add}>
          {t("add")}
        </Button>
        <Button onClick={() => leave(true)}>{t("notNow")}</Button>
      </div>
      {question}
    </section>
  );
}
