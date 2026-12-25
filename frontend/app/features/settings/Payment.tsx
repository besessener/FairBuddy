"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useState } from "react";

import { ActionRow } from "../../components/ActionRow";
import { ErrorBlock } from "../../components/ErrorBlock";
import { IconButton } from "../../components/IconButton";
import { Menu } from "../../components/Menu";
import { useResource } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { useSend } from "../../hooks/send";
import type { PaymentDetailsInput } from "../../lib/client";
import { detailsInput } from "../../lib/payments/details";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";
import { groupedIban, maskedIban, paypalPage } from "./payment";
import type { Method } from "./PaymentDialog";
import { Row, Section } from "./Section";

const PaymentDialog = dynamic(
  () => import("./PaymentDialog").then((module) => module.PaymentDialog),
  { ssr: false },
);

const METHODS = ["paypal", "bank", "other"] as const;
const EMPTY = {
  paypal: "noPaypal",
  bank: "noBank",
  other: "noOther",
} as const;

function Details({
  details,
  reload,
}: {
  details: PaymentDetailsInput;
  reload: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const { guard, blocked } = useOnlineOnly();
  const { send } = useSend();
  const [open, setOpen] = useState<Method | null>(null);
  const [isShown, setIsShown] = useState(false);
  const { paypal, bank, other } = details;

  const values: Record<Method, ReactNode> = {
    paypal: paypal && `paypal.me/${paypal.handle}`,
    bank: bank && (
      <>
        {bank.name}
        <br />
        <span className="figures">
          {isShown ? groupedIban(bank.iban) : maskedIban(bank.iban)}
        </span>
      </>
    ),
    other: other?.text,
  };
  const put = async (next: PaymentDetailsInput) => {
    const isDone = await send((client) => client.putMyPaymentDetails(next));
    if (isDone) reload();
    return isDone;
  };
  const remove = async (method: Method) => {
    if (!(await put({ ...details, [method]: null }))) return;
    showToast({ text: t("seen"), undo: () => void put(details) });
  };

  return (
    <>
      {METHODS.map((method) => {
        const name = t(method);
        const value = values[method];
        if (!value)
          return (
            <ActionRow
              key={method}
              title={name}
              hint={t(EMPTY[method])}
              icon="plus"
              aria-haspopup="dialog"
              aria-disabled={blocked}
              aria-label={t("addOf", { what: name })}
              onClick={() => guard(() => setOpen(method))}
            />
          );
        return (
          <Row key={method} title={name} hint={value}>
            <div className="-mr-[min(0.75rem,var(--m))] flex items-center">
              {method === "bank" && (
                <IconButton
                  icon={isShown ? "eyeOff" : "eye"}
                  label={t(isShown ? "hideIban" : "showIban")}
                  onClick={() => setIsShown(!isShown)}
                />
              )}
              <Menu
                label={t("changeOf", { what: name })}
                items={[
                  ...(method === "paypal" && paypal
                    ? [
                        {
                          label: t("openPage"),
                          icon: "forward" as const,
                          onSelect: () =>
                            void window.open(
                              paypalPage(paypal.handle),
                              "_blank",
                              "noopener",
                            ),
                        },
                      ]
                    : []),
                  {
                    label: c("edit"),
                    icon: "edit",
                    onSelect: () => guard(() => setOpen(method)),
                  },
                  {
                    label: c("remove"),
                    icon: "trash",
                    danger: true,
                    onSelect: () => guard(() => void remove(method)),
                  },
                ]}
              />
            </div>
          </Row>
        );
      })}
      {open && (
        <PaymentDialog
          method={open}
          stored={details}
          onSaved={reload}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** Loaded each time and never kept on the device. */
export function Payment() {
  const t = useT(messages);
  const c = useT(common);
  const { online } = useOnlineOnly();
  const { status, data, reload } = useResource("payment", (client, signal) =>
    client.getMyPaymentDetails(signal),
  );
  return (
    <Section id="payment">
      {data ? (
        <Details details={detailsInput(data)} reload={reload} />
      ) : status === "failed" ? (
        online ? (
          <ErrorBlock title={c("loadFailed")} onRetry={reload} />
        ) : (
          <Row title={c("needsConnection")} hint={t("paymentOffline")} />
        )
      ) : (
        // As high as the rows that come.
        METHODS.map((method) => (
          <Row
            key={method}
            title={t(method)}
            hint={<span className="invisible">{t(EMPTY[method])}</span>}
          >
            <span aria-hidden="true" className="bone size-5" />
          </Row>
        ))
      )}
      <p className="py-3 text-meta text-muted">{t("privacy")}</p>
    </Section>
  );
}
