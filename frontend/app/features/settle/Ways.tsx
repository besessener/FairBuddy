"use client";

import { type ReactNode, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Button } from "../../components/Button";
import { CopyRow } from "../../components/CopyRow";
import { Icon, type IconName } from "../../components/Icon";
import { QrCode } from "../../components/QrCode";
import { useSync } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import type {
  BankDetails,
  Group,
  Member,
  Minor,
  PaymentDetails,
  PaymentMethod,
} from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import { bankReference, epcPayload } from "../../lib/payments/bank";
import { paypalAsks, paypalUrl } from "../../lib/payments/paypal";
import { shareOrCopy, sharePicture } from "../../lib/share";
import { showToast } from "../../lib/toast";
import { groupUrl, settingsUrl } from "../../lib/urls";
import { messages } from "./messages";
import { hasDetails, spacedIban, wasJustChanged } from "./settle";

interface Way {
  group: Group;
  amount: Minor;
  method: PaymentMethod;
  details: PaymentDetails | null;
  /** On the desktop the code is large and stands first. The rows that go with it are elsewhere. */
  wide: boolean;
}

function Hint({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <p className="flex gap-2 text-small text-muted-foreground">
      <Icon name={icon} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2 rounded-control bg-accent-soft p-3 text-small font-medium">
      <Icon name="warning" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** On a phone the code is for a second device, so it waits behind a button. */
function Folded({ children }: { children: ReactNode }) {
  const t = useT(messages);
  const [open, setOpen] = useState(false);
  if (open) return children;
  return (
    <Button full icon="qr" onClick={() => setOpen(true)}>
      {t("showCode")}
    </Button>
  );
}

const referenceOf = (group: Group, payer: Member) =>
  bankReference(`${group.name}, ${payer.name}`) || "FairBuddy";

/** Everything a banking app asks for, one row to copy each. */
export function BankRows({
  bank,
  group,
  payer,
  amount,
  onCopy,
}: {
  bank: BankDetails;
  group: Group;
  payer: Member;
  amount: Minor;
  onCopy?: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const { currency } = group;
  return (
    <div className="divide-y">
      <CopyRow label={t("accountName")} value={bank.name} />
      <CopyRow
        label={t("iban")}
        value={spacedIban(bank.iban)}
        copy={bank.iban}
        onCopy={onCopy}
      />
      {bank.bic && <CopyRow label={t("bic")} value={bank.bic} />}
      <CopyRow
        label={t("amount")}
        value={format.money(amount, currency)}
        copy={format.plain(amount, currency)}
      />
      <CopyRow label={t("reference")} value={referenceOf(group, payer)} />
    </div>
  );
}

/** "PayPal can't do this amount" or "it will ask for 1,251 HUF". Null: it takes the amount as it is. */
function useLimits(amount: Minor, currency: string): string | null {
  const t = useT(messages);
  const format = useFormat();
  const asks = paypalAsks(amount, currency);
  if (asks === null)
    return t("paypalNever", { currency: format.currencyName(currency) });
  return asks === amount
    ? null
    : t("paypalWhole", { amount: format.money(asks, currency) });
}

/** I pay: where the money goes, and how it gets there. */
export function PayWay({
  group,
  amount,
  method,
  details,
  wide,
  payee,
  calm,
  isUnopened,
  onLeave,
}: Way & {
  payee: Member;
  /** The other person has not been in this group yet, so nobody sees the details. */
  isUnopened: boolean;
  /** Another button is the first one now. */
  calm: boolean;
  /** Somebody goes off to send the money. */
  onLeave: (method: PaymentMethod) => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const { mode } = useSync();
  const { name } = payee;
  const money = format.money(amount, group.currency);
  const limits = useLimits(amount, group.currency);
  const me = group.members.find(({ id }) => id === group.me)!;

  const ask = async () => {
    const path = isUnopened ? groupUrl({ g: group.id }) : settingsUrl();
    const text = t(isUnopened ? "openGroupText" : "askText", {
      name,
      amount: money,
      group: group.name,
      link: location.origin + path,
    });
    const result = await shareOrCopy({ text });
    if (result === "copied") showToast({ text: t("textCopied") });
    if (result === "failed")
      showToast({ text: t("copyFailed"), tone: "error" });
  };

  if (isUnopened)
    return (
      <div className="space-y-3">
        {method === "cash" && <Hint icon="check">{t("cashPay")}</Hint>}
        <p className="text-body">{t("notOpened", { name })}</p>
        <Button icon="share" onClick={ask}>
          {t("openGroup", { name })}
        </Button>
      </div>
    );
  if (method === "cash") return <Hint icon="check">{t("cashPay")}</Hint>;

  const chosen = details?.[method];
  if (!chosen) {
    const missing = {
      paypal: t("noPaypal", { name }),
      bank: t("noBank", { name }),
      other: t("noOther", { name }),
    }[method];
    return (
      <div className="space-y-3">
        <p className="text-body">
          {hasDetails(details) ? missing : t("noDetails", { name })}
        </p>
        <Button icon="share" onClick={ask}>
          {t("askDetails", { name })}
        </Button>
      </div>
    );
  }

  const warning = (
    <>
      {mode === "demo" && <Notice>{t("demoDetails")}</Notice>}
      {wasJustChanged(chosen, todayLocal()) && (
        <Notice>
          {t("changed", {
            name,
            date: format.date(chosen.updatedAt.slice(0, 10), "long"),
          })}
        </Notice>
      )}
    </>
  );

  if (method === "other") {
    return (
      <div className="space-y-3">
        {warning}
        <CopyRow
          label={t("otherWay", { name })}
          value={details.other!.text}
          onCopy={() => onLeave("other")}
        />
      </div>
    );
  }

  if (method === "paypal") {
    const { handle } = details.paypal!;
    const url = paypalUrl(handle, amount, group.currency);
    return (
      <div className="space-y-3">
        {warning}
        {limits && <Notice>{limits}</Notice>}
        {url && wide && (
          <QrCode
            data={url}
            label={t("paypalCode", { amount: money })}
            caption={t("scanCameraSelf")}
          />
        )}
        <p className="text-center text-body font-medium wrap-anywhere">
          paypal.me/{handle}
        </p>
        {url && (
          <>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onLeave("paypal")}
              className={`button w-full ${calm ? "" : "button-primary"}`}
            >
              {t("openPaypal", { amount: money })}
            </a>
            <p className="text-center text-small text-muted-foreground">
              {t("checkPerson")}
            </p>
            {!wide && (
              <Folded>
                <QrCode data={url} label={t("paypalCode", { amount: money })} />
              </Folded>
            )}
          </>
        )}
      </div>
    );
  }

  const bank = details.bank!;
  const code =
    group.currency === "EUR"
      ? epcPayload(bank, amount, referenceOf(group, me))
      : null;
  const share = async () => {
    const { qrPng } = await import("../../lib/qr");
    onLeave("bank");
    await sharePicture(await qrPng(code!), `${t("pictureName")}.png`);
  };
  const picture = code && (
    <CodeOf
      key={`${amount}${bank.iban}`}
      code={code}
      label={t("bankCode", { amount: money })}
      caption={t("bankHow")}
    />
  );
  return (
    <div className="space-y-3">
      {warning}
      {wide && picture}
      {!wide && (
        <BankRows
          {...{ bank, group, amount }}
          payer={me}
          onCopy={() => onLeave("bank")}
        />
      )}
      {code ? (
        !wide && (
          <>
            <p className="text-small text-muted-foreground">{t("bankHow")}</p>
            <Button full icon="share" onClick={share}>
              {t("sharePicture")}
            </Button>
            <Folded>{picture}</Folded>
          </>
        )
      ) : (
        <Hint icon="qr">{t("bankEuro")}</Hint>
      )}
    </div>
  );
}

/** Keeps its bytes, so that the code is not drawn again with every change around it. */
function CodeOf({
  code,
  label,
  caption,
}: {
  code: Uint8Array<ArrayBuffer>;
  label: string;
  caption: string;
}) {
  const [data] = useState(code);
  return <QrCode data={data} label={label} caption={caption} />;
}

/** I am owed: the code for the other person comes first. */
export function GetWay({
  group,
  amount,
  method,
  details,
  payer,
}: Omit<Way, "wide"> & { payer: Member }) {
  const t = useT(messages);
  const format = useFormat();
  const { name } = payer;
  const money = format.money(amount, group.currency);
  const limits = useLimits(amount, group.currency);

  if (method === "cash") return <Hint icon="check">{t("cashGet")}</Hint>;

  if (!details?.[method]) {
    const hint = {
      paypal: t("addPaypal", { name }),
      bank: t("addBank", { name }),
      other: t("addOther"),
    }[method];
    return (
      <div className="space-y-3">
        <p className="text-body">{hint}</p>
        <AppLink href={`${settingsUrl()}#payment`} className="button">
          <Icon name="plus" />
          {t("add")}
        </AppLink>
      </div>
    );
  }

  if (method === "other") {
    return (
      <div>
        <p className="text-small text-muted-foreground">{t("myOtherWay")}</p>
        <p className="text-body font-medium wrap-anywhere">
          {details.other!.text}
        </p>
      </div>
    );
  }

  if (method === "paypal") {
    const url = paypalUrl(details.paypal!.handle, amount, group.currency);
    return (
      <div className="space-y-3">
        {url && (
          <QrCode
            data={url}
            label={t("paypalCode", { amount: money })}
            caption={t("scanCamera", { name })}
          />
        )}
        {limits && <Notice>{limits}</Notice>}
      </div>
    );
  }

  const bank = details.bank!;
  const code =
    group.currency === "EUR"
      ? epcPayload(bank, amount, referenceOf(group, payer))
      : null;
  return code ? (
    <CodeOf
      key={`${amount}${bank.iban}`}
      code={code}
      label={t("bankCode", { amount: money })}
      caption={t("scanBank", { name })}
    />
  ) : (
    <div className="space-y-3">
      <BankRows {...{ bank, group, payer, amount }} />
      <Hint icon="qr">{t("bankEuro")}</Hint>
    </div>
  );
}
