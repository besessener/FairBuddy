"use client";

import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { Slab } from "../../components/Slab";
import { Foot, StickyFoot } from "../../components/Foot";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { ErrorBlock } from "../../components/ErrorBlock";
import { SelectField } from "../../components/SelectField";
import { SkeletonRows } from "../../components/SkeletonRows";
import { TextField } from "../../components/TextField";
import { useActions, useAppState, useResource } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOverlayFocus } from "../../hooks/screen";
import type {
  CurrencyCode,
  Entry,
  Group,
  IsoDate,
  Member,
  MemberId,
  Minor,
  PaymentDetails,
  PaymentMethod,
} from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import { haptic } from "../../lib/prefs";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { ulid } from "../../lib/ulid";
import { Ask, MarkPaid } from "./Actions";
import { AmountInput } from "./AmountInput";
import { messages } from "./messages";
import {
  ReminderDialog,
  useRemindedToday,
  useReminder,
} from "./ReminderDialog";
import { keepSent } from "./sent";
import {
  firstMethod,
  halfOf,
  maySeeDetails,
  METHODS,
  nextStep,
  noteOf,
  openAmount,
  type Pair,
  payingMembers,
  paymentEntry,
  paypalLinkOf,
  samePayment,
  sentOf,
} from "./settle";
import { useAmount } from "./useAmount";
import { type Payment, useQuestion } from "./useQuestion";
import { GetWay, PayCode, PayWay } from "./Ways";

const NO_ENTRIES: Record<string, Entry> = {};

function Person({ member, text }: { member: Member; text: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar {...member} />
      <span className="min-w-0 wrap-anywhere">{text}</span>
    </span>
  );
}

interface Parties {
  group: Group;
  payer: Member;
  payee: Member;
}

/** Who pays whom. The face of the payee stands before the name, wherever a language puts it. */
function Headline({ group, payer, payee, wide }: Parties & { wide: boolean }) {
  const t = useT(messages);
  const sentence =
    payer.id === group.me
      ? t("youPay", { name: "|" })
      : payee.id === group.me
        ? t("paysYou", { name: payer.name })
        : t("pays", { a: payer.name, b: "|" });
  const [lead = "", rest] = sentence.split("|");
  const Heading = wide ? "h3" : "h2";
  return (
    <Heading
      className={`flex flex-wrap items-center gap-2.5 text-title ${wide ? "mb-4 min-h-11 pb-1.5" : "mb-5 short:mb-3"}`}
    >
      <Person member={payer} text={lead} />
      {rest !== undefined && <Person member={payee} text={payee.name} />}
    </Heading>
  );
}

function Footnote({
  group,
  payer,
  payee,
  wasReminded,
}: Parties & { wasReminded: boolean }) {
  const t = useT(messages);
  const gets = payee.id === group.me;
  return (
    <p className="text-meta text-muted">
      {[
        gets && wasReminded && t("remindedToday", { name: payer.name }),
        !gets && payee.account && t("willConfirm", { name: payee.name }),
        t("noTransfer"),
      ]
        .filter(Boolean)
        .join(" ")}
    </p>
  );
}

/** Null is all of it, whatever that is by then. */
function AllOrHalf({
  open,
  amount,
  currency,
  onChange,
}: {
  open: Minor;
  amount: Minor | null;
  currency: CurrencyCode;
  onChange: (text: string | null) => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const half = halfOf(open);
  return (
    <ChoiceGroup
      look="words"
      legend={t("part")}
      hideLegend
      value={amount === open ? "all" : amount === half ? "half" : ""}
      onChange={(part) =>
        onChange(part === "all" ? null : format.plain(half, currency))
      }
      options={[
        { value: "all", label: t("all") },
        {
          value: "half",
          label: t("half", { amount: format.money(half, currency) }),
        },
      ]}
    />
  );
}

/** What the payee has written about getting money, or I have. Others do not see any of it. */
function useDetails(group: Group, pair: Pair) {
  const theirs = maySeeDetails(group, pair);
  const isMine = pair.payee === group.me;
  const { status, data, error, reload } = useResource<PaymentDetails | null>(
    theirs
      ? `payment:${group.id}:${pair.payee}`
      : isMine
        ? "payment:me"
        : "none",
    async (client, signal) =>
      theirs
        ? client.getMemberPaymentDetails(group.id, pair.payee, signal)
        : isMine
          ? client.getMyPaymentDetails(signal)
          : null,
  );
  const isUnopened = error?.code === "not_opened";
  return {
    details: data,
    canSee: theirs || isMine,
    isLoading: (theirs || isMine) && status === "loading",
    hasFailed: status === "failed" && !isUnopened,
    isUnopened,
    reload,
  };
}

/** How the money gets there, as soon as it is known. */
function Way({
  found: { details, canSee, isLoading, hasFailed, isUnopened, reload },
  amount,
  paypalLink,
  wide,
  onLeave,
  ...rest
}: Parties & {
  found: ReturnType<typeof useDetails>;
  amount: Minor | null;
  method: PaymentMethod;
  wide: boolean;
  paypalLink: ReactNode;
  onLeave: (method: PaymentMethod) => void;
}) {
  const c = useT(common);
  if (isLoading) return <SkeletonRows rows={3} />;
  if (hasFailed) return <ErrorBlock title={c("loadFailed")} onRetry={reload} />;
  if (!canSee || amount === null) return null;
  return rest.payer.id === rest.group.me ? (
    <PayWay
      {...{ ...rest, amount, details, wide, paypalLink, isUnopened, onLeave }}
    />
  ) : (
    <GetWay {...{ ...rest, amount, details }} />
  );
}

/** Two people and what is open between them. */
function Settle({
  group: current,
  pair,
  wide,
  date,
  heading,
  onClose,
  remindButton,
  isReminding,
  onRemind,
}: {
  group: Group;
  pair: Pair;
  wide: boolean;
  /** Null: today. */
  date: IsoDate | null;
  /** Off where the two people were chosen just above. */
  heading: boolean;
  onClose: () => void;
  remindButton: RefObject<HTMLButtonElement | null>;
  isReminding: boolean;
  onRemind: (amount: Minor) => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const { createEntry } = useActions();
  // Once it is saved, the panel stays as it was until it is gone.
  const [saved, setSaved] = useState<Group | null>(null);
  const group = saved ?? current;
  const entries = useAppState((state) => state.entries[group.id] ?? NO_ENTRIES);

  const { currency } = group;
  const money = (amount: Minor) => format.money(amount, currency);
  const [payer, payee] = [pair.payer, pair.payee].map((id) =>
    group.members.find((member) => member.id === id)!,
  ) as [Group["members"][number], Group["members"][number]];
  const wasReminded = useRemindedToday(group, payer.id, isReminding);
  const pays = payer.id === group.me;
  const gets = payee.id === group.me;

  const open = openAmount(group, pair);
  const { text, amount, hasChanged, error, setTyped, check, input } = useAmount(
    open,
    currency,
  );
  const found = useDetails(group, pair);
  const { details, isLoading } = found;
  const [chosen, setChosen] = useState<PaymentMethod | null>(null);
  const method = chosen ?? firstMethod(details, amount ?? 100, currency);

  const { question, ask, dismiss } = useQuestion(group.id, pair, (sent) =>
    t("didSend", { amount: money(sent), name: payee.name }),
  );

  const save = (payment: Payment) => {
    setSaved(group);
    const { undo } = createEntry(
      group.id,
      paymentEntry({
        ...payment,
        id: ulid(),
        pair,
        currency,
        date: date ?? todayLocal(),
      }),
    );
    keepSent(null);
    haptic("saved");
    const left = open - payment.amount;
    showToast({
      text:
        left > 0
          ? t("savedPart", { paid: money(payment.amount), left: money(left) })
          : t("saved"),
      undo: undo ?? undefined,
    });
    onClose();
  };
  const saveOnce = (payment: Payment) => {
    const same = samePayment(
      Object.values(entries),
      pair,
      payment.amount,
      date ?? todayLocal(),
    );
    if (same) ask({ ...payment, about: "again", found: same });
    else save(payment);
  };
  const submit = () => {
    if (check() && amount !== null) saveOnce({ amount, method });
  };

  const note = noteOf({ open, amount, hasChanged, gets });

  const leave = (by: PaymentMethod) => {
    if (amount === null) return;
    setTyped(text);
    keepSent(sentOf(group, pair, amount, by));
  };
  const paypal = paypalLinkOf(group, pair, details, amount, method);
  const step = nextStep(question !== null, paypal);
  const openPaypal = paypal && (
    <a
      href={paypal}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => leave("paypal")}
      className={step === "ask" ? "word word-main" : "slab"}
    >
      {t("openPaypal", { amount: money(amount!) })}
      {step !== "ask" && <Icon name="arrow" size={24} />}
    </a>
  );
  const parties = { group, payer, payee };
  const footnote = <Footnote {...parties} wasReminded={wasReminded} />;
  // Between two others there is nothing to see for a way to pay: only one to choose.
  const isMine = pays || gets;

  return (
    <div className="flex flex-1 flex-col">
      <div
        className={`flex-1 ${wide ? "grid grid-cols-2 grid-rows-[auto_1fr] items-start gap-x-10" : "stack-4 short:stack-2"}`}
      >
        <div>
          {heading && <Headline {...parties} wide={wide} />}
          <AmountInput
            ref={input}
            value={text}
            currency={currency}
            error={error}
            note={
              note &&
              t(note.key, { amount: money(note.amount), name: payee.name })
            }
            widest={money(open)}
            onChange={setTyped}
          >
            {open > 1 && (
              <AllOrHalf {...{ open, amount, currency }} onChange={setTyped} />
            )}
          </AmountInput>
          {wide && <div className="mt-4">{footnote}</div>}
        </div>
        <div className={wide ? "stack-4 row-span-2" : "stack-4"}>
          {isLoading ? (
            <div className="h-11 border-b" />
          ) : (
            <ChoiceGroup
              hideLegend={isMine}
              look={isMine ? "tabs" : "words"}
              legend={t(pays ? "howPay" : gets ? "howGet" : "howOther")}
              value={method}
              onChange={(value) => setChosen(value as PaymentMethod)}
              options={METHODS.map((value) => ({ value, label: t(value) }))}
              className={isMine ? "justify-between" : ""}
            />
          )}
          <Way
            {...{ ...parties, amount, method, wide, found }}
            paypalLink={step === "ask" && openPaypal}
            onLeave={leave}
          />
        </div>
        {wide && pays && !isLoading && details && amount !== null && (
          <PayCode {...{ group, amount, method, details }} />
        )}
      </div>
      {!wide && <div className="mt-6">{footnote}</div>}
      <StickyFoot page={!wide}>
        {step === "ask" ? (
          <Ask
            question={question!}
            currency={currency}
            name={payee.name}
            onYes={(payment) =>
              question!.about === "sent" ? saveOnce(payment) : save(payment)
            }
            onNo={dismiss}
          />
        ) : step === "openPaypal" ? (
          <Foot
            words={
              <Button
                variant="main"
                onClick={submit}
                className="min-h-14 w-full"
              >
                {t("markPaid")}
              </Button>
            }
          >
            {openPaypal}
          </Foot>
        ) : (
          <MarkPaid
            isEmpty={text.trim() === ""}
            gets={gets}
            onSave={submit}
            remindButton={remindButton}
            onRemind={open > 0 ? () => onRemind(amount ?? open) : undefined}
          />
        )}
      </StickyFoot>
    </div>
  );
}

/** The title of what has taken the place of the panel, and the way back to it. */
export interface Step {
  title: string;
  onBack: () => void;
}

/** On the desktop the panel is in a dialog already, so the reminder takes its place. */
function ReminderPanel({
  onStep,
  ...props
}: Parameters<typeof useReminder>[0] & {
  onStep: ((step: Step | null) => void) | undefined;
}): ReactNode {
  const { title, fields, send } = useReminder(props);
  const enter = useEffectEvent(() =>
    onStep?.({ title, onBack: props.onClose }),
  );
  const leave = useEffectEvent(() => onStep?.(null));
  useLayoutEffect(() => {
    enter();
    return () => leave();
  }, []);
  return (
    <>
      <div
        ref={useOverlayFocus()}
        tabIndex={-1}
        role="group"
        aria-label={title}
        className="grid grid-cols-2 gap-x-10"
      >
        {fields}
      </div>
      <StickyFoot>{send}</StickyFoot>
    </>
  );
}

interface PanelProps {
  group: Group;
  payer: MemberId | null;
  payee: MemberId | null;
  /** Two columns, for the dialog of the desktop, which brings the title. Else this is a whole screen. */
  wide: boolean;
  /** For that dialog: what its bar says while the reminder is open. */
  onStep?: (step: Step | null) => void;
  onClose: () => void;
}

/** Without a payer and a payee, both are asked for: "Record another payment". */
export function SettlePanel(props: PanelProps) {
  // Another payment starts anew, also when only the address has changed.
  return <Panel key={`${props.payer}-${props.payee}`} {...props} />;
}

function Panel({ group, payer, payee, wide, onStep, onClose }: PanelProps) {
  const focus = useOverlayFocus();
  const t = useT(messages);
  const c = useT(common);
  const known = (id: MemberId | null) =>
    group.members.some((member) => member.id === id) ? id! : "";
  const people = payingMembers(group);
  const [from, setFrom] = useState(known(payer) || (payee ? "" : group.me));
  const [to, setTo] = useState(
    known(payee) ||
      (people.length === 2 && !payer
        ? people.find(({ id }) => id !== group.me)!.id
        : ""),
  );
  const [date, setDate] = useState<IsoDate>(todayLocal);
  const [reminder, setReminder] = useState<Minor | null>(null);
  const remindButton = useRef<HTMLButtonElement>(null);
  const fixed = known(payer) !== "" && known(payee) !== "" && payer !== payee;

  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In a dialog that showed something else before, the control with the focus is gone.
    const place = content.current?.closest("[data-dialog-body]");
    if (place && !place.contains(document.activeElement))
      content.current?.querySelector<HTMLElement>("input, select")?.focus();
  }, []);

  const closeReminder = () => {
    setReminder(null);
    // The button is there again after this render.
    if (wide) setTimeout(() => remindButton.current?.focus());
  };
  const Reminder = wide ? ReminderPanel : ReminderDialog;

  const options = people.map(({ id, name }) => ({
    value: id,
    label: id === group.me ? c("you") : name,
  }));
  const withEmpty = (value: string) =>
    value === "" ? [{ value: "", label: t("choose") }, ...options] : options;
  /** The same person on both sides: the two change places. */
  const choose = (side: "from" | "to", id: MemberId) => {
    if (side === "from") {
      if (id === to) setTo(from);
      setFrom(id);
    } else {
      if (id === from) setFrom(to);
      setTo(id);
    }
  };

  return (
    <div className={wide ? "" : "flex flex-1 flex-col"}>
      {!wide && (
        <div className="bleed sticky top-0 z-10 flex min-h-14 items-center gap-1 bg-ground px-[calc(var(--m)-0.75rem)] pt-[env(safe-area-inset-top)]">
          <IconButton icon="back" label={c("back")} onClick={onClose} />
          <h1
            ref={focus}
            tabIndex={-1}
            className="min-w-0 flex-1 py-1 text-head wrap-anywhere"
          >
            {t(fixed ? "settleUp" : "another")}
          </h1>
        </div>
      )}
      {reminder !== null && (
        <Reminder
          group={group}
          member={from}
          amount={reminder}
          onStep={onStep}
          onClose={closeReminder}
        />
      )}
      <div
        ref={content}
        className={
          wide && reminder !== null
            ? "hidden"
            : "flex flex-1 flex-col pt-2 short:pt-0"
        }
      >
        {!fixed && (
          <div className={`stack-5 pb-6 ${from && to ? "" : "flex-1"}`}>
            <div>
              {wide ? (
                <h3 className="text-title">{t("who")}</h3>
              ) : (
                <h2 className="text-title">{t("who")}</h2>
              )}
              <p className="mt-1 text-meta text-muted">{t("whoHint")}</p>
            </div>
            <div
              className={`grid gap-x-4 gap-y-5 ${wide ? "grid-cols-3" : "grid-cols-2 *:last:col-span-2"}`}
            >
              <SelectField
                label={t("from")}
                name="from"
                value={from}
                onChange={(id) => choose("from", id)}
                options={withEmpty(from)}
              />
              <SelectField
                label={t("to")}
                name="to"
                value={to}
                onChange={(id) => choose("to", id)}
                options={withEmpty(to)}
              />
              <TextField
                label={t("date")}
                name="date"
                type="date"
                value={date}
                onChange={setDate}
              />
            </div>
          </div>
        )}
        {from !== "" && to !== "" ? (
          <Settle
            key={`${from}${to}`}
            group={group}
            pair={{ payer: from, payee: to }}
            wide={wide}
            date={fixed ? null : date || todayLocal()}
            heading={fixed}
            onClose={onClose}
            remindButton={remindButton}
            isReminding={reminder !== null}
            onRemind={setReminder}
          />
        ) : (
          <StickyFoot page={!wide}>
            <Slab
              aria-disabled
              onClick={() =>
                content.current
                  ?.querySelector<HTMLElement>(`[name=${from ? "to" : "from"}]`)
                  ?.focus()
              }
            >
              {t("noPair")}
            </Slab>
          </StickyFoot>
        )}
      </div>
    </div>
  );
}
