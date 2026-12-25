"use client";

import dynamic from "next/dynamic";
import { createContext, type ReactNode, useContext, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Avatar, FaceRow } from "../../components/Avatar";
import { BigNumber } from "../../components/BigNumber";
import { CategoryIcon } from "../../components/CategoryIcon";
import { Dialog } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { Photo } from "../../components/Photo";
import { SkeletonRows } from "../../components/SkeletonRows";
import { FACES } from "../../components/tiles";
import { useGroup } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOverlayFocus } from "../../hooks/screen";
import type { Entry, EntryId, Group, Minor } from "../../lib/client";
import { categories, kinds } from "../../lib/i18n/messages";
import { groupUrl } from "../../lib/urls";
import { localDay } from "../activity/feed";
import { PendingPayments } from "../home/PendingPayments";
import { effectOf, holdersOf, partsOf, restOf, stripOf } from "./entry";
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
  const { who, name } = useEntryWords(group).payer(entry);
  const date = format.date(entry.date, "long");
  if (entry.kind === "payment") return t("onDate", { date });
  const isRefund = entry.kind === "refund";
  return t(`${isRefund ? "gotBackOn" : "paidOn"}${who}`, { name, date });
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <Subheading className="mb-1 text-head">{title}</Subheading>
      {children}
    </section>
  );
}

function People({
  group,
  parts,
  currency,
  isStrip = false,
}: {
  group: Group;
  parts: Record<string, Minor>;
  currency: string;
  /** Tiles as wide as the share, as long as there is room for them. */
  isStrip?: boolean;
}) {
  const { nameOf } = useEntryWords(group);
  return (
    <ul className={isStrip ? "share-strip" : "divide-y"}>
      {partsOf(parts, group).map(({ id, amount }) => {
        const member = group.members.find((other) => other.id === id);
        return (
          <li
            key={id}
            style={isStrip ? { flexGrow: amount } : undefined}
            className={`${id === group.me ? "font-bold" : ""} ${isStrip ? member && FACES[member.color] : "flex min-h-12 items-center gap-3"}`}
          >
            {member && <Avatar {...member} size={28} />}
            <span
              className={isStrip ? undefined : "min-w-0 flex-1 wrap-anywhere"}
            >
              {nameOf(id)}
            </span>
            <Money amount={amount} currency={currency} />
          </li>
        );
      })}
    </ul>
  );
}

function Shares({ group, entry }: Props) {
  const t = useT(messages);
  const format = useFormat();
  const { nameOf } = useEntryWords(group);
  const strip = stripOf(entry.shares, (id, share) => ({
    name: nameOf(id),
    amount: format.money(share, group.currency),
  }));
  const people = (
    <People
      group={group}
      parts={entry.shares}
      currency={group.currency}
      isStrip={strip !== null}
    />
  );
  if (!strip) return <Section title={t("parts")}>{people}</Section>;
  return (
    <section className={`strip-${strip} @container bleed mt-5`}>
      <Subheading className="sr-only">{t("parts")}</Subheading>
      {people}
    </section>
  );
}

function Items({ group, entry }: Props) {
  const t = useT(messages);
  const { nameOf } = useEntryWords(group);
  if (entry.split.mode !== "items") return null;
  const rest = restOf(entry);
  return (
    <Section title={t("items")}>
      <ul className="divide-y">
        {entry.split.items.map((item, index) => {
          const holders = holdersOf(item);
          const who = holders
            .map(({ id, units }) =>
              units > 1 ? `${nameOf(id)} × ${units}` : nameOf(id),
            )
            .join(", ");
          return (
            <li
              key={index}
              className="flex min-h-14 flex-wrap items-center justify-end gap-x-3 py-2"
            >
              <span className="min-w-0 flex-[1_1_8rem] wrap-anywhere">
                <span className="font-medium">{item.name || t("items")}</span>
                <span className="block text-meta text-muted">
                  {who || t("everyone")}
                </span>
              </span>
              {/* More of them, and their names need the room. */}
              {holders.length <= 5 && (
                <FaceRow
                  size={18}
                  members={group.members.filter(({ id }) =>
                    holders.some((holder) => holder.id === id),
                  )}
                />
              )}
              <Money
                amount={item.price}
                currency={entry.currency}
                className="min-w-18 text-right"
              />
            </li>
          );
        })}
        {rest !== 0 && (
          <li className="flex min-h-12 items-center justify-between gap-3 text-muted">
            {t(rest > 0 ? "tip" : "discount")}
            <Money amount={rest} currency={entry.currency} />
          </li>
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
        className="mt-1 block w-44"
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
    <p className="mt-2 text-meta text-muted figures">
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
  const { key, amount, isGood } = effectOf(entry, group.me);
  return (
    <p className={`mt-3 text-go ${isGood ? "text-plus" : ""}`}>
      {t(key, { amount: format.money(amount, group.currency) })}
    </p>
  );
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
  // It counts at once when the other person has no account, but nobody has said that it came.
  const hasAccount = group.members.some(
    ({ id, account }) => id === to && account,
  );
  return (
    <div className="mt-4 space-y-1">
      {(hasAccount || !entry.confirmed) && (
        <p className="flex items-center gap-2">
          <Icon name={entry.confirmed ? "check" : "clock"} />
          {entry.confirmed
            ? isMe
              ? t("confirmedByYou")
              : t("confirmed", { name })
            : t("waiting", { name })}
        </p>
      )}
      {entry.method && (
        <p className="text-meta text-muted">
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
    <li>{`${text}, ${format.date(localDay(at), "day")}`}</li>
  );
  const isEdited = updatedAt !== createdAt && updatedBy;
  return (
    <section className="mt-8 border-t">
      <div className="flex flex-wrap items-center justify-between gap-x-4 py-1.5">
        <ul className="text-meta text-muted">
          {line(by(createdBy, "addedBy", "addedByYou"), createdAt)}
          {isEdited &&
            line(by(updatedBy, "editedBy", "editedByYou"), updatedAt)}
        </ul>
        <Subheading>
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
            className="word word-icon"
          >
            {t("history")}
            <span className={isOpen ? "rotate-180" : ""}>
              <Icon name="down" size={16} />
            </span>
          </button>
        </Subheading>
      </div>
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
  const category = useT(categories);
  const kindName = useT(kinds);
  const focus = useOverlayFocus();
  const { kind } = entry;
  const isPayment = kind === "payment";
  const isRefund = kind === "refund";
  const hasSeveral = payersOf(entry).length > 1;
  return (
    <EntryHeading value={Heading}>
      <article>
        <header>
          <Heading
            ref={Heading === "h1" ? focus : undefined}
            tabIndex={-1}
            className="text-title wrap-anywhere"
          >
            {words.title(entry)}
          </Heading>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            <p className="flex min-w-0 items-center gap-2">
              <FaceRow
                members={(isPayment
                  ? [...payersOf(entry), receiverOf(entry)]
                  : payersOf(entry)
                ).flatMap((id) =>
                  group.members.filter((member) => member.id === id),
                )}
              />
              <span>
                <PaidOn group={group} entry={entry} />
              </span>
            </p>
            <p className="flex items-center gap-1 text-muted">
              <CategoryIcon category={entry.category} kind={kind} />
              {kind === "expense"
                ? category(entry.category ?? "other")
                : kindName(kind)}
            </p>
          </div>
          <div className="mt-7">
            <BigNumber amount={entry.baseAmount} currency={group.currency} />
          </div>
          <Original entry={entry} />
          {!isPayment && <Effect group={group} entry={entry} />}
        </header>

        {isPayment ? (
          <PaymentState group={group} entry={entry} />
        ) : (
          <>
            <Shares group={group} entry={entry} />
            {hasSeveral && (
              <Section title={t(isRefund ? "whoGot" : "whoPaid")}>
                <People
                  group={group}
                  parts={entry.payers}
                  currency={entry.currency}
                />
              </Section>
            )}
            <Items group={group} entry={entry} />
          </>
        )}
        {entry.note && (
          <Section title={t("note")}>
            <p className="wrap-anywhere whitespace-pre-line">{entry.note}</p>
          </Section>
        )}
        <PhotoPart group={group} entry={entry} />
        {entry.ruleId && (
          <p className="mt-6 flex flex-wrap items-center gap-x-2">
            <Icon name="repeat" />
            {t("repeats")}
            <AppLink
              href={groupUrl({ g: group.id, view: "recurring" })}
              className="word"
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
