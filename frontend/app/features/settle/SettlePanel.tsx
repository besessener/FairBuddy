"use client";

import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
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
import { announce } from "../../lib/announce";
import type {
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
import { parseAmount } from "../../lib/forms/amount";
import { haptic } from "../../lib/haptics";
import { common } from "../../lib/i18n/messages";
import { paypalUrl } from "../../lib/payments/paypal";
import { showToast } from "../../lib/toast";
import { ulid } from "../../lib/ulid";
import { AmountInput } from "./AmountInput";
import { messages } from "./messages";
import {
  ReminderDialog,
  useRemindedToday,
  useReminder,
} from "./ReminderDialog";
import { keepSent, readSent } from "./sent";
import {
  firstMethod,
  halfOf,
  maySeeDetails,
  METHODS,
  openAmount,
  type Pair,
  payingMembers,
  paymentEntry,
  samePayment,
} from "./settle";
import { GetWay, PayCode, PayWay } from "./Ways";

const NO_ENTRIES: Record<string, Entry> = {};

type Payment = { amount: Minor; method: PaymentMethod };
/** What stands in place of the buttons: did the money leave, or is this payment there already? */
type Question = Payment & { about: "sent" | "again"; found?: Entry };

function Ask({
  text,
  yes,
  no,
  onYes,
  onNo,
}: {
  text: string;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
}) {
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
            <Button onClick={onNo}>{no}</Button>
          </>
        }
      >
        <Slab icon="check" onClick={onYes}>
          {yes}
        </Slab>
      </Foot>
    </div>
  );
}

function Person({ member, text }: { member: Member; text: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar {...member} />
      <span className="min-w-0 wrap-anywhere">{text}</span>
    </span>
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
  const c = useT(common);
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
  const [first] = useState(open);
  // Null: all that is open, also when the balance changes. What somebody has entered stays.
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? (open > 0 ? format.plain(open, currency) : "");
  const hasChanged = typed === null && open !== first && open > 0;
  const changed = t("changedOpen", { amount: money(open) });
  const tellChange = useEffectEvent(() => {
    if (hasChanged) announce(changed);
  });
  useEffect(() => tellChange(), [open]);
  const input = useRef<HTMLInputElement>(null);
  const parsed = parseAmount(text, currency);
  const amount = "minor" in parsed ? parsed.minor : null;
  const [checked, setChecked] = useState(false);
  const wrong =
    !checked || amount !== null
      ? null
      : text.trim() === ""
        ? t("noAmount")
        : t("wrongAmount", { example: format.plain(1250, currency) });

  const theirs = maySeeDetails(group, pair);
  const loads = theirs || gets;
  const { status, data, error, reload } = useResource<PaymentDetails | null>(
    theirs ? `payment:${group.id}:${payee.id}` : gets ? "payment:me" : "none",
    async (client, signal) =>
      theirs
        ? client.getMemberPaymentDetails(group.id, payee.id, signal)
        : gets
          ? client.getMyPaymentDetails(signal)
          : null,
  );
  const loading = loads && status === "loading";
  const isUnopened = error?.code === "not_opened";
  const [chosen, setChosen] = useState<PaymentMethod | null>(null);
  const method = chosen ?? firstMethod(data, amount ?? 100, currency);

  const [question, setQuestion] = useState<Question | null>(() => {
    const sent = readSent(group.id, pair);
    return sent && { ...sent, about: "sent" };
  });
  const back = useEffectEvent(() => {
    const sent = readSent(group.id, pair);
    if (document.hidden || !sent || question) return;
    setQuestion({ ...sent, about: "sent" });
    announce(t("didSend", { amount: money(sent.amount), name: payee.name }));
  });
  useEffect(() => {
    const listener = () => back();
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  }, []);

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
    const found = samePayment(
      Object.values(entries),
      pair,
      payment.amount,
      date ?? todayLocal(),
    );
    if (found) setQuestion({ ...payment, about: "again", found });
    else save(payment);
  };
  const submit = () => {
    setChecked(true);
    if (amount === null) {
      haptic("rejected");
      input.current?.focus();
    } else saveOnce({ amount, method });
  };

  const left = amount === null ? 0 : open - amount;
  const note = () => {
    if (hasChanged) return changed;
    if (open === 0) return t("nothingOpen");
    if (left > 0) return t("leftOpen", { amount: money(left) });
    if (left === 0) return null;
    return gets
      ? t("tooMuchMe", { amount: money(-left) })
      : t("tooMuch", { amount: money(-left), name: payee.name });
  };

  const leave = (by: PaymentMethod) => {
    if (amount === null) return;
    setTyped(text);
    keepSent({ ...pair, group: group.id, amount, method: by });
  };
  const paypal =
    pays && method === "paypal" && data?.paypal && amount !== null
      ? paypalUrl(data.paypal.handle, amount, currency)
      : null;
  /** The main action, until somebody comes back from PayPal. */
  const openPaypal = (look: string) => (
    <a
      href={paypal!}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => leave("paypal")}
      className={look}
    >
      {t("openPaypal", { amount: money(amount!) })}
      {look === "slab" && <Icon name="arrow" />}
    </a>
  );
  const way = loading ? (
    <SkeletonRows rows={3} />
  ) : status === "failed" && !isUnopened ? (
    <ErrorBlock title={c("loadFailed")} onRetry={reload} />
  ) : !loads || amount === null ? null : pays ? (
    <PayWay
      group={group}
      payee={payee}
      amount={amount}
      method={method}
      details={data}
      wide={wide}
      paypalLink={question && openPaypal("word word-main")}
      isUnopened={isUnopened}
      onLeave={leave}
    />
  ) : (
    <GetWay
      group={group}
      payer={payer}
      amount={amount}
      method={method}
      details={data}
    />
  );

  const actions = question ? (
    <Ask
      text={
        question.about === "sent"
          ? t("didSend", { amount: money(question.amount), name: payee.name })
          : t("again", {
              amount: money(question.amount),
              date: format.date(question.found!.date, "long"),
            })
      }
      yes={t(question.about === "sent" ? "yesPaid" : "yesAgain")}
      no={question.about === "sent" ? t("notYet") : c("cancel")}
      onYes={() =>
        question.about === "sent" ? saveOnce(question) : save(question)
      }
      onNo={() => {
        keepSent(null);
        setQuestion(null);
      }}
    />
  ) : paypal ? (
    <Foot
      words={
        <Button variant="main" onClick={submit} className="min-h-14 w-full">
          {t("markPaid")}
        </Button>
      }
    >
      {openPaypal("slab")}
    </Foot>
  ) : (
    <Foot
      words={
        gets &&
        open > 0 && (
          <Button ref={remindButton} onClick={() => onRemind(amount ?? open)}>
            {t("remind")}
          </Button>
        )
      }
    >
      <Slab
        icon="check"
        aria-disabled={text.trim() === "" || undefined}
        onClick={submit}
      >
        {t(text.trim() === "" ? "noAmount" : gets ? "gotMoney" : "markPaid")}
      </Slab>
    </Foot>
  );

  const footnote = (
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
  // The face of the payee stands before the name, wherever a language puts it.
  const [lead = "", rest] = (
    pays
      ? t("youPay", { name: "|" })
      : gets
        ? t("paysYou", { name: payer.name })
        : t("pays", { a: payer.name, b: "|" })
  ).split("|");

  const Heading = wide ? "h3" : "h2";
  // Between two others there is nothing to see for a way to pay: only one to choose.
  const isMine = pays || gets;

  return (
    <div className="flex flex-1 flex-col">
      <div
        className={`flex-1 ${wide ? "grid grid-cols-2 grid-rows-[auto_1fr] items-start gap-x-10" : "stack-4 short:stack-2"}`}
      >
        <div>
          {heading && (
            <Heading
              className={`flex flex-wrap items-center gap-2.5 text-title ${wide ? "mb-4 min-h-11 pb-1.5" : "mb-5 short:mb-3"}`}
            >
              <Person member={payer} text={lead} />
              {rest !== undefined && (
                <Person member={payee} text={payee.name} />
              )}
            </Heading>
          )}
          <AmountInput
            ref={input}
            value={text}
            currency={currency}
            error={wrong}
            note={note()}
            widest={money(open)}
            onChange={(value) => {
              setTyped(value);
              setChecked(false);
            }}
          >
            {open > 1 && (
              <ChoiceGroup
                look="words"
                legend={t("part")}
                hideLegend
                value={
                  amount === open
                    ? "all"
                    : amount === halfOf(open)
                      ? "half"
                      : ""
                }
                onChange={(part) =>
                  setTyped(
                    part === "all"
                      ? null
                      : format.plain(halfOf(open), currency),
                  )
                }
                options={[
                  { value: "all", label: t("all") },
                  {
                    value: "half",
                    label: t("half", { amount: money(halfOf(open)) }),
                  },
                ]}
              />
            )}
          </AmountInput>
          {wide && <div className="mt-4">{footnote}</div>}
        </div>
        <div className={wide ? "stack-4 row-span-2" : "stack-4"}>
          {loading ? (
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
          {way}
        </div>
        {wide && pays && !loading && data && amount !== null && (
          <PayCode {...{ group, amount, method }} details={data} />
        )}
      </div>
      {!wide && <div className="mt-6">{footnote}</div>}
      <StickyFoot page={!wide}>{actions}</StickyFoot>
    </div>
  );
}

/** On the desktop the panel is in a dialog already, so the reminder takes its place. */
function ReminderPanel(props: Parameters<typeof useReminder>[0]): ReactNode {
  const c = useT(common);
  const { title, fields, send } = useReminder(props);
  return (
    <>
      <h3 ref={useOverlayFocus()} tabIndex={-1} className="mb-5 text-title">
        {title}
      </h3>
      <div className="grid grid-cols-2 gap-x-10">{fields}</div>
      <StickyFoot words={<Button onClick={props.onClose}>{c("back")}</Button>}>
        {send}
      </StickyFoot>
    </>
  );
}

interface PanelProps {
  group: Group;
  payer: MemberId | null;
  payee: MemberId | null;
  /** Two columns, for the dialog of the desktop, which brings the title. Else this is a whole screen. */
  wide: boolean;
  onClose: () => void;
}

/** Without a payer and a payee, both are asked for: "Record another payment". */
export function SettlePanel(props: PanelProps) {
  // Another payment starts anew, also when only the address has changed.
  return <Panel key={`${props.payer}-${props.payee}`} {...props} />;
}

function Panel({ group, payer, payee, wide, onClose }: PanelProps) {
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
    <div
      className={
        wide
          ? ""
          : "-mb-[calc(6rem+env(safe-area-inset-bottom))] flex min-h-dvh flex-col md:-mb-12"
      }
    >
      {!wide && (
        <div className="bleed sticky top-0 z-10 flex min-h-14 items-center gap-1 bg-ground px-[calc(var(--m)-0.75rem)] pt-[env(safe-area-inset-top)]">
          <IconButton icon="back" label={c("back")} onClick={onClose} />
          <h1
            ref={focus}
            tabIndex={-1}
            className="min-w-0 flex-1 py-1 font-bold wrap-anywhere"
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
          <div className={`stack-4 pb-6 ${from && to ? "" : "flex-1"}`}>
            <div>
              {wide ? (
                <h3 className="text-title">{t("who")}</h3>
              ) : (
                <h2 className="text-title">{t("who")}</h2>
              )}
              <p className="mt-1 text-meta text-muted">{t("whoHint")}</p>
            </div>
            <div
              className={`grid gap-3 ${wide ? "grid-cols-3" : "grid-cols-2 *:last:col-span-2"}`}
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
