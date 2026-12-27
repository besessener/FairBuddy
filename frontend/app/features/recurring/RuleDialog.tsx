"use client";

import { type FormEvent, useId, useState } from "react";

import { Slab } from "../../components/Slab";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { Dialog } from "../../components/Dialog";
import { SelectField } from "../../components/SelectField";
import { TextField } from "../../components/TextField";
import { useHeldGroup } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useSend } from "../../hooks/send";
import type { Group, Rule, RuleInterval } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";
import { repaired, updateOf } from "./schedule";
import { useWords } from "./words";

const INTERVALS = ["week", "month", "year"] as const;

/** When it repeats; and who pays, if the one who paid has left. */
export function RuleDialog({
  group,
  rule,
  onClose,
}: {
  group: Group;
  rule: Rule;
  onClose: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const words = useWords();
  const form = useId();
  const { send, isBusy } = useSend(group.id);
  const [every, setEvery] = useState<RuleInterval>(rule.every);
  const [start, setStart] = useState(rule.start);
  const [end, setEnd] = useState(rule.end ?? "");
  const [wasSent, setWasSent] = useState(false);
  const isOrphan = rule.status === "paused" && rule.reason !== null;
  // Whoever pays now, unless they have left.
  const [payer, setPayer] = useState(
    () =>
      group.members.find(
        ({ id, archived }) => !archived && rule.template.payers[id],
      )?.id ?? group.me,
  );
  const { entries } = useHeldGroup(group.id);
  const hasMade = entries.some(({ ruleId }) => ruleId === rule.id);

  const isEarly = end !== "" && end < start;
  const title = words.title(rule);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setWasSent(true);
    if (!start || isEarly) return;
    let next: string | null = null;
    const change = {
      every,
      start,
      end: end || null,
      ...(isOrphan && {
        status: "active" as const,
        template: repaired(rule, group, payer),
      }),
    };
    const isDone = await send(async (client) => {
      const done = await client.updateRule(
        group.id,
        rule.id,
        updateOf(rule, change),
      );
      ({ next } = done.rule);
    });
    if (!isDone) return;
    onClose();
    showToast({
      text: next
        ? t("changedToast", { date: format.date(next) })
        : t("changedEnd"),
    });
  };

  return (
    <Dialog
      title={isOrphan ? t("payerLeft", { title }) : title}
      onClose={onClose}
      footer={
        <Slab icon="check" type="submit" form={form} busy={isBusy}>
          {c("save")}
        </Slab>
      }
    >
      <form id={form} noValidate onSubmit={submit} className="stack-5">
        {isOrphan && (
          <SelectField
            label={t("payer")}
            name="payer"
            value={payer}
            onChange={setPayer}
            options={group.members
              .filter(({ archived }) => !archived)
              .map(({ id, name }) => ({
                value: id,
                label: id === group.me ? c("you") : name,
              }))}
          />
        )}
        <ChoiceGroup
          legend={t("rhythm")}
          look="words"
          value={every}
          onChange={(value) => setEvery(value as RuleInterval)}
          options={INTERVALS.map((value) => ({ value, label: t(value) }))}
        />
        <TextField
          label={t("start")}
          name="start"
          type="date"
          value={start}
          onChange={setStart}
          error={wasSent && !start ? t("startMissing") : undefined}
        />
        <TextField
          label={t("end")}
          name="end"
          type="date"
          value={end}
          onChange={setEnd}
          hint={t("endHint")}
          error={wasSent && isEarly ? t("endEarly") : undefined}
        />
        <p aria-live="polite" className="font-medium">
          {start && words.schedule({ every, start, end: null })}
        </p>
        {/* An expense that was there before the rule does not ask about all future ones. */}
        <p className="text-meta text-muted">
          {t(hasMade ? "amountHint" : "amountHintNew")}
        </p>
      </form>
    </Dialog>
  );
}
