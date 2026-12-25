"use client";

import { type ReactNode, useEffect, useId, useState } from "react";

import { Slab } from "../../components/Slab";
import { CheckRow } from "../../components/CheckRow";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { useActions, useResource } from "../../hooks/data";
import { useLanguage, useT } from "../../hooks/i18n";
import { balancesOf } from "../../lib/balances";
import type { Group, MemberId, Minor } from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import { transfers } from "../../lib/domain/transfers";
import { type Language, resolveLocale } from "../../lib/i18n/core";
import { createFormat } from "../../lib/i18n/format";
import { paypalAsks } from "../../lib/payments/paypal";
import { hasShareSheet, shareOrCopy } from "../../lib/share";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";
import { reminderText, summaryText, type Tone, TONES } from "./reminder";

interface Props {
  group: Group;
  member: MemberId | "all";
  amount: Minor;
  onClose: () => void;
}

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "de", label: "Deutsch" },
];

const reminded = (group: Group, member: MemberId) =>
  `reminded.${group.id}.${member}`;

/** Kept on this device only. Read again when `isReminding` changes. */
export function useRemindedToday(
  group: Group,
  member: MemberId,
  isReminding: boolean,
): boolean {
  const { readLast } = useActions();
  const [day, setDay] = useState<string | null>(null);
  const key = reminded(group, member);
  useEffect(() => {
    void readLast<string>(key).then(setDay);
  }, [key, readLast, isReminding]);
  return day === todayLocal();
}

/** The choices, the message and the button, for a dialog and for the panel of the desktop. */
export function useReminder({ group, member, amount, onClose }: Props): {
  title: string;
  fields: ReactNode;
  send: ReactNode;
} {
  const t = useT(messages);
  const field = useId();
  const { writeLast } = useActions();
  const [language, setLanguage] = useState<Language>(useLanguage());
  const [tone, setTone] = useState<Tone>("friendly");
  const [withPaypal, setWithPaypal] = useState(true);
  const [withBank, setWithBank] = useState(false);
  const [own, setOwn] = useState<string | null>(null);

  const person = group.members.find(({ id }) => id === member);
  const { data } = useResource("payment:me", (client, signal) =>
    client.getMyPaymentDetails(signal),
  );
  const canPaypal =
    person !== undefined &&
    data?.paypal != null &&
    paypalAsks(amount, group.currency) !== null;
  const canBank = person !== undefined && data?.bank != null;

  const { money } = createFormat(resolveLocale(language, navigator.languages));
  const made = person
    ? reminderText({
        group,
        member: person,
        amount,
        tone,
        language,
        money,
        paypal: canPaypal && withPaypal ? data.paypal!.handle : null,
        bank: canBank && withBank ? data.bank : null,
      })
    : summaryText(group, transfers(balancesOf(group)), language, money);
  const text = own ?? made;
  const change =
    <V,>(set: (value: V) => void) =>
    (value: V) => {
      set(value);
      setOwn(null);
    };

  const send = async () => {
    const result = await shareOrCopy({ text });
    if (result === "stopped") return;
    if (result === "failed") {
      showToast({ text: t("copyFailed"), tone: "error" });
      return;
    }
    if (person) void writeLast(reminded(group, person.id), todayLocal());
    if (result === "copied") showToast({ text: t("textCopied") });
    onClose();
  };

  return {
    title: person ? t("reminder", { name: person.name }) : t("summary"),
    fields: (
      <>
        <div className="space-y-5">
          {person && (
            <ChoiceGroup
              legend={t("tone")}
              look="words"
              value={tone}
              onChange={change((value: string) => setTone(value as Tone))}
              options={TONES.map((value) => ({ value, label: t(value) }))}
            />
          )}
          <ChoiceGroup
            legend={t("language")}
            look="words"
            value={language}
            onChange={change((value: string) => setLanguage(value as Language))}
            options={LANGUAGES}
          />
          {(canPaypal || canBank) && (
            <div>
              {canPaypal && (
                <CheckRow
                  label={t("withPaypal")}
                  checked={withPaypal}
                  onChange={change(setWithPaypal)}
                />
              )}
              {canBank && (
                <CheckRow
                  label={t("withBank")}
                  checked={withBank}
                  onChange={change(setWithBank)}
                />
              )}
            </div>
          )}
        </div>
        <TextField
          label={t("text")}
          name={field}
          multiline
          value={text}
          onChange={setOwn}
        />
      </>
    ),
    send: (
      <Slab icon={hasShareSheet() ? "share" : "copy"} onClick={send}>
        {hasShareSheet() ? t("share") : t("copyText")}
      </Slab>
    ),
  };
}

export function ReminderDialog(props: Props) {
  const { title, fields, send } = useReminder(props);
  return (
    <Dialog title={title} onClose={props.onClose} footer={send}>
      <div className="space-y-5">{fields}</div>
    </Dialog>
  );
}
