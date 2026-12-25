"use client";

import { type FormEvent, type ReactNode, useId, useState } from "react";

import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { TextField } from "../../components/TextField";
import { useLanguage, useT } from "../../hooks/i18n";
import { focusInvalid } from "../../hooks/invalid";
import { useSend } from "../../hooks/send";
import type { FieldCode, PaymentDetailsInput } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { needsBic, normalizeIban } from "../../lib/payments/bank";
import { checkPaymentField } from "../../lib/payments/details";
import { parsePaypalHandle } from "../../lib/payments/paypal";
import { showToast } from "../../lib/toast";
import { messages as settings } from "./messages";
import { groupedIban } from "./payment";
import {
  type BankField,
  countryName,
  ibanLengths,
  readBank,
} from "./payment/bank";
import { messages } from "./payment/messages";

export type Method = keyof PaymentDetailsInput;

interface FormProps {
  stored: PaymentDetailsInput;
  onSaved: () => void;
  onClose: () => void;
}

function Frame({
  method,
  stored,
  read,
  onSaved,
  onClose,
  children,
}: FormProps & {
  method: Method;
  /** Null when something is wrong; the fields say what. */
  read: () => Partial<PaymentDetailsInput> | null;
  children: ReactNode;
}) {
  const t = useT(messages);
  const s = useT(settings);
  const c = useT(common);
  const form = useId();
  const { send, isBusy } = useSend();

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const change = read();
    if (!change) return focusInvalid(event.currentTarget);
    const isSaved = await send((client) =>
      client.putMyPaymentDetails({ ...stored, ...change }),
    );
    if (!isSaved) return;
    onSaved();
    onClose();
    showToast({ text: t("saved") });
  };

  return (
    <Dialog
      title={s(method)}
      onClose={onClose}
      footer={
        <Button type="submit" form={form} variant="primary" full busy={isBusy}>
          {c("save")}
        </Button>
      }
    >
      <form id={form} noValidate onSubmit={save} className="space-y-5">
        {children}
        <p className="text-small text-muted-foreground">{t("purpose")}</p>
      </form>
    </Dialog>
  );
}

function PaypalForm(props: FormProps) {
  const t = useT(messages);
  const s = useT(settings);
  const [text, setText] = useState(props.stored.paypal?.handle ?? "");
  const [isWrong, setIsWrong] = useState(false);
  const read = () => {
    const handle = parsePaypalHandle(text);
    setIsWrong(!handle);
    return handle ? { paypal: { handle } } : null;
  };
  return (
    <Frame {...props} method="paypal" read={read}>
      <TextField
        label={t("handle")}
        name="paypal"
        value={text}
        autoComplete="off"
        placeholder="paypal.me/AdaExample"
        hint={t("handleHint")}
        error={
          isWrong
            ? t(/\S@\S/.test(text) ? "handleEmail" : "handleBad")
            : undefined
        }
        onBlur={() => setIsWrong(text !== "" && !parsePaypalHandle(text))}
        onChange={(value) => {
          setText(value);
          setIsWrong(false);
        }}
      />
      <a
        href="https://www.paypal.com/paypalme/"
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-11 items-center gap-2 text-body underline underline-offset-4"
      >
        {t("handleFind")}
        <span className="sr-only">({s("newTab")})</span>
        <Icon name="forward" size={16} />
      </a>
    </Frame>
  );
}

function BankForm(props: FormProps) {
  const t = useT(messages);
  const language = useLanguage();
  const { bank } = props.stored;
  const [form, setForm] = useState({
    name: bank?.name ?? "",
    iban: groupedIban(bank?.iban ?? ""),
    bic: bank?.bic ?? "",
  });
  const [errors, setErrors] = useState<Partial<Record<BankField, FieldCode>>>(
    {},
  );

  const textOf = (field: BankField): string | undefined => {
    const code = errors[field];
    if (!code) return undefined;
    if (field === "name") {
      return t(
        code === "required"
          ? "nameMissing"
          : code === "length"
            ? "nameLong"
            : "nameBad",
      );
    }
    if (field === "bic")
      return t(code === "required" ? "bicMissing" : "bicBad");
    if (code === "iban_length") {
      const { country, length, actual } = ibanLengths(form.iban);
      return t("size", {
        country: countryName(country, language),
        length: String(length),
        actual: String(actual),
      });
    }
    if (code === "iban_country") return t("country");
    if (code === "iban_checksum") return t("checksum");
    return t(code === "required" ? "ibanMissing" : "characters");
  };
  const change = (field: BankField) => (value: string) => {
    setForm({ ...form, [field]: value });
    setErrors({ ...errors, [field]: undefined });
  };
  const check = (field: BankField) => () => {
    if (!form[field].trim()) return;
    if (field === "iban") {
      setForm({ ...form, iban: groupedIban(normalizeIban(form.iban)) });
    }
    setErrors({ ...errors, [field]: readBank(form).errors?.[field] });
  };
  const read = () => {
    const result = readBank(form);
    setErrors(result.errors ?? {});
    return result.bank && { bank: result.bank };
  };

  return (
    <Frame {...props} method="bank" read={read}>
      <TextField
        label={t("name")}
        name="holder"
        value={form.name}
        autoComplete="off"
        maxLength={70}
        hint={t("nameHint")}
        error={textOf("name")}
        onBlur={check("name")}
        onChange={change("name")}
      />
      <TextField
        label={t("iban")}
        name="iban"
        value={form.iban}
        autoComplete="off"
        placeholder="DE89 3704 0044 0532 0130 00"
        error={textOf("iban")}
        onBlur={check("iban")}
        onChange={change("iban")}
      />
      {(needsBic(normalizeIban(form.iban)) || form.bic) && (
        <TextField
          label={t("bic")}
          name="bic"
          value={form.bic}
          autoComplete="off"
          hint={t("bicHint")}
          error={textOf("bic")}
          onBlur={check("bic")}
          onChange={change("bic")}
        />
      )}
    </Frame>
  );
}

function OtherForm(props: FormProps) {
  const t = useT(messages);
  const [text, setText] = useState(props.stored.other?.text ?? "");
  const [error, setError] = useState<FieldCode | null>(null);
  const read = () => {
    const checked = checkPaymentField("other", text);
    if ("value" in checked) return { other: { text: checked.value } };
    setError(checked.error);
    return null;
  };
  const wrong =
    error === "required"
      ? "otherMissing"
      : error === "length"
        ? "otherLong"
        : "otherBad";
  return (
    <Frame {...props} method="other" read={read}>
      <TextField
        label={t("other")}
        name="other"
        value={text}
        autoComplete="off"
        maxLength={60}
        placeholder={t("otherExample")}
        error={error ? t(wrong) : undefined}
        onChange={(value) => {
          setText(value);
          setError(null);
        }}
      />
    </Frame>
  );
}

const FORMS = { paypal: PaypalForm, bank: BankForm, other: OtherForm };

export function PaymentDialog({
  method,
  ...props
}: FormProps & { method: Method }) {
  const Form = FORMS[method];
  return <Form {...props} />;
}
