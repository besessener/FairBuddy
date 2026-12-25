"use client";

import dynamic from "next/dynamic";
import { createContext, type ReactNode, useContext, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Avatar } from "../../components/Avatar";
import { CategoryIcon } from "../../components/CategoryIcon";
import { Dialog } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { Total } from "../../components/Total";
import { Photo } from "../../components/Photo";
import { SkeletonRows } from "../../components/SkeletonRows";
import { useGroup } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOverlayFocus } from "../../hooks/screen";
import type { Entry, EntryId, Group, Minor } from "../../lib/client";
import { myEffect } from "../../lib/ledger";
import { groupUrl } from "../../lib/urls";
import { localDay } from "../activity/feed";
import { PendingPayments } from "../home/PendingPayments";
import { holdersOf, partsOf, restOf } from "./entry";
import { payersOf, receiverOf } from "./words/people";
import { messages } from "./messages";
import { useEntryWords } from "./words/useEntryWords";

const History = dynamic(
  () => import("./History").then((module) => module.History),
  { ssr: false, loading: () => <SkeletonRows rows={2} /> },
);
const GoneEntry = dynamic(
  () => import("./GoneEntry").then((module) => module.GoneEntry),
  { ssr: false },
);

interface Props {
  group: Group;
  entry: Entry;
}

/** The heading of the entry itself; its parts are one level below. */
const EntryHeading = createContext<"h1" | "h2">("h1");

function Subheading({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return useContext(EntryHeading) === "h1" ? (
    <h2 className={className}>{children}</h2>
  ) : (
    <h3 className={className}>{children}</h3>
  );
}

/** "Mira paid on 24 December 2025" */
function PaidOn({ group, entry }: Props) {
  const t = useT(messages);
  const format = useFormat();
  const { isMe, name } = useEntryWords(group).payer(entry);
  const date = format.date(entry.date, "long");
  if (entry.kind === "payment") return t("onDate", { date });
  if (entry.kind === "refund")
    return isMe ? t("youGotBackOn", { date }) : t("gotBackOn", { name, date });
  return isMe ? t("youPaidOn", { date }) : t("paidOn", { name, date });
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <Subheading className="mb-1 text-label text-muted-foreground">
        {title}
      </Subheading>
      {children}
    </section>
  );
}

/** A name, dots, an amount: the line of a receipt. */
function Leader({
  children,
  amount,
  currency,
  isStrong = false,
}: {
  children: ReactNode;
  amount: Minor;
  currency: string;
  isStrong?: boolean;
}) {
  return (
    <li
      className={`flex min-h-10 items-center gap-2 ${isStrong ? "font-semibold" : ""}`}
    >
      {children}
      <span
        aria-hidden="true"
        className="mt-1.5 min-w-4 flex-1 self-center border-b-2 border-dotted border-control-border"
      />
      <Money amount={amount} currency={currency} />
    </li>
  );
}

function People({
  group,
  parts,
  currency,
}: {
  group: Group;
  parts: Record<string, Minor>;
  currency: string;
}) {
  const { nameOf } = useEntryWords(group);
  return (
    <ul>
      {partsOf(parts, group).map(({ id, amount }) => {
        const member = group.members.find((other) => other.id === id);
        return (
          <Leader
            key={id}
            amount={amount}
            currency={currency}
            isStrong={id === group.me}
          >
            {member && <Avatar {...member} size={28} />}
            <span className="min-w-0 wrap-anywhere">{nameOf(id)}</span>
          </Leader>
        );
      })}
    </ul>
  );
}

function Items({ group, entry }: Props) {
  const t = useT(messages);
  const { nameOf } = useEntryWords(group);
  if (entry.split.mode !== "items") return null;
  const rest = restOf(entry);
  return (
    <Section title={t("items")}>
      <ul>
        {entry.split.items.map((item, index) => {
          const holders = holdersOf(item);
          const who = holders
            .map(({ id, units }) =>
              units > 1 ? `${nameOf(id)} × ${units}` : nameOf(id),
            )
            .join(", ");
          return (
            <Leader key={index} amount={item.price} currency={entry.currency}>
              <span className="min-w-0 py-1 wrap-anywhere">
                {item.name || t("items")}
                <span className="block text-small text-muted-foreground">
                  {who || t("everyone")}
                </span>
              </span>
            </Leader>
          );
        })}
        {rest !== 0 && (
          <Leader amount={rest} currency={entry.currency}>
            {t(rest > 0 ? "tip" : "discount")}
          </Leader>
        )}
      </ul>
    </Section>
  );
}

function PhotoPart({ group, entry }: Props) {
  const t = useT(messages);
  const words = useEntryWords(group);
  const [isLarge, setIsLarge] = useState(false);
  if (!entry.imageId) return null;
  const title = words.title(entry);
  const photo = {
    groupId: group.id,
    imageId: entry.imageId,
    alt: t("photoOf", { title }),
  };
  return (
    <Section title={t("photo")}>
      <button
        type="button"
        aria-label={t("openPhoto", { title })}
        onClick={() => setIsLarge(true)}
        className="mt-1 block w-44 rounded-card"
      >
        <Photo {...photo} width={4} height={3} />
      </button>
      {isLarge && (
        <Dialog
          size="full"
          title={t("photo")}
          onClose={() => setIsLarge(false)}
        >
          <Photo {...photo} width={3} height={4} />
        </Dialog>
      )}
    </Section>
  );
}

/** What it was in another currency, and how that became the amount above. */
function Original({ entry }: { entry: Entry }) {
  const t = useT(messages);
  const format = useFormat();
  if (entry.currency === entry.baseCurrency) return null;
  const amount = format.money(entry.amount, entry.currency);
  return (
    <p className="mt-2 text-small text-muted-foreground tabular-nums">
      {entry.rate
        ? t("atRate", {
            amount,
            rate: entry.rate.replace(".", format.separator),
          })
        : t("byBank", { amount })}
    </p>
  );
}

function Effect({ group, entry }: Props) {
  const t = useT(messages);
  const format = useFormat();
  const effect = myEffect(entry, group.me);
  const text = () => {
    if (effect === null) return t("effectNot");
    if (effect === 0) return t("effectNone");
    const amount = format.money(Math.abs(effect), group.currency);
    return t(effect > 0 ? "effectBack" : "effectOwe", { amount });
  };
  const tone = !effect ? "" : effect > 0 ? "text-positive" : "text-negative";
  return <p className={`mt-3 text-body font-semibold ${tone}`}>{text()}</p>;
}

function PaymentState({ group, entry }: Props) {
  const t = useT(messages);
  const { nameOf } = useEntryWords(group);
  const to = receiverOf(entry);
  const isMe = to === group.me;
  const name = nameOf(to);
  if (entry.confirmed === false && isMe)
    return (
      <div className="mt-4">
        <PendingPayments group={group} entries={[entry]} />
      </div>
    );
  return (
    <div className="mt-4 space-y-1">
      <p className="flex items-center gap-2">
        <Icon name={entry.confirmed ? "check" : "clock"} />
        {entry.confirmed
          ? isMe
            ? t("confirmedByYou")
            : t("confirmed", { name })
          : t("waiting", { name })}
      </p>
      {entry.method && (
        <p className="text-small text-muted-foreground">
          {t("method", { method: t(entry.method) })}
        </p>
      )}
    </div>
  );
}

function Trail({ group, entry }: Props) {
  const t = useT(messages);
  const format = useFormat();
  const [isOpen, setIsOpen] = useState(false);
  const { createdBy, createdAt, updatedBy, updatedAt } = entry;
  const by = (
    actor: typeof createdBy,
    key: "addedBy" | "editedBy",
    mine: "addedByYou" | "editedByYou",
  ) => {
    if (!actor) return t("addedByRule");
    return actor.id === group.me ? t(mine) : t(key, { name: actor.name });
  };
  const line = (text: string, at: string) => (
    <li className="flex flex-wrap justify-between gap-x-4">
      {text}
      <span>{format.date(localDay(at))}</span>
    </li>
  );
  const isEdited = updatedAt !== createdAt && updatedBy;
  return (
    <section className="mt-6 border-t pt-4">
      <ul className="space-y-0.5 text-small text-muted-foreground">
        {line(by(createdBy, "addedBy", "addedByYou"), createdAt)}
        {isEdited && line(by(updatedBy, "editedBy", "editedByYou"), updatedAt)}
      </ul>
      <Subheading>
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="button button-quiet -ml-3 gap-1.5"
        >
          {t("history")}
          <span className={isOpen ? "rotate-180" : ""}>
            <Icon name="down" size={16} />
          </span>
        </button>
      </Subheading>
      {isOpen && <History group={group} entry={entry} />}
    </section>
  );
}

function Details({
  group,
  entry,
  heading: Heading,
}: Props & { heading: "h1" | "h2" }) {
  const t = useT(messages);
  const words = useEntryWords(group);
  const focus = useOverlayFocus();
  const { kind } = entry;
  const isPayment = kind === "payment";
  const isRefund = kind === "refund";
  const hasSeveral = payersOf(entry).length > 1;
  return (
    <EntryHeading value={Heading}>
      <article>
        <header>
          <div className="flex items-start gap-3">
            <CategoryIcon category={entry.category} kind={kind} />
            <div className="min-w-0 flex-1">
              <Heading
                ref={Heading === "h1" ? focus : undefined}
                tabIndex={-1}
                className="text-title-lg wrap-anywhere"
              >
                {words.title(entry)}
              </Heading>
              <p className="mt-0.5 text-body text-muted-foreground">
                <PaidOn group={group} entry={entry} />
              </p>
            </div>
          </div>
          <p className="mt-4">
            <Total
              amount={entry.baseAmount}
              currency={group.currency}
              size="lg"
            />
          </p>
          <Original entry={entry} />
          {!isPayment && <Effect group={group} entry={entry} />}
        </header>

        {isPayment ? (
          <PaymentState group={group} entry={entry} />
        ) : (
          <>
            {hasSeveral && (
              <Section title={t(isRefund ? "whoGot" : "whoPaid")}>
                <People
                  group={group}
                  parts={entry.payers}
                  currency={entry.currency}
                />
              </Section>
            )}
            <Section title={t(isRefund ? "whoGets" : "whoOwes")}>
              <People
                group={group}
                parts={entry.shares}
                currency={group.currency}
              />
            </Section>
            <Items group={group} entry={entry} />
          </>
        )}
        {entry.note && (
          <Section title={t("note")}>
            <p className="text-body wrap-anywhere whitespace-pre-line">
              {entry.note}
            </p>
          </Section>
        )}
        <PhotoPart group={group} entry={entry} />
        {entry.ruleId && (
          <p className="mt-6 flex flex-wrap items-center gap-x-2">
            <Icon name="repeat" />
            {t("repeats")}
            <AppLink
              href={groupUrl({ g: group.id, view: "recurring" })}
              className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
            >
              {t("seeRepeats")}
            </AppLink>
          </p>
        )}
        <Trail group={group} entry={entry} />
      </article>
    </EntryHeading>
  );
}

/** Everything about one entry. Opening it asks the server for nothing but the photo. */
export function EntryDetails({
  group,
  entryId,
  heading = "h2",
}: {
  group: Group;
  entryId: EntryId;
  heading?: "h1" | "h2";
}) {
  const { entries, complete } = useGroup(group.id);
  const entry = entries.find(({ id }) => id === entryId);
  if (entry) return <Details group={group} entry={entry} heading={heading} />;
  if (!complete) return <SkeletonRows rows={5} />;
  return <GoneEntry group={group} entryId={entryId} heading={heading} />;
}
