"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { FaceRow } from "../../components/Avatar";
import { BalanceDisplay } from "../../components/BalanceDisplay";
import { Icon } from "../../components/Icon";
import { messages as shared } from "../../components/messages";
import { useFormat, useT } from "../../hooks/i18n";
import { sumTotals } from "../../lib/balances";
import type { Group } from "../../lib/client";
import { groupUrl } from "../../lib/urls";
import { type NextPayment, nextPayments } from "./payments";

const SettleNextDialog = dynamic(
  () => import("./SettleNext").then((module) => module.SettleNextDialog),
  { ssr: false },
);

const settleUrl = ({ group, person, iPay }: NextPayment) =>
  groupUrl({
    g: group.id,
    settle: true,
    payer: iPay ? group.me : person.id,
    payee: iPay ? person.id : group.me,
  });
const placeOf = ({ group }: NextPayment) => `${group.emoji} ${group.name}`;

/** What others pay me: on to the only payment, or to the list of them. */
function Incoming({
  next,
  onChoose,
  title,
  note,
}: {
  next: NextPayment[];
  onChoose: () => void;
  title: ReactNode;
  note: string;
}) {
  const row = {
    className:
      "flex min-h-15 w-full items-center gap-3 border-b py-2 text-left focus-visible:-outline-offset-3 active:bg-wash",
    children: (
      <>
        {/* With large text the words go below the faces, which do not give way. */}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          <FaceRow
            members={next.map(({ person }) => person)}
            max={3}
            size={36}
          />
          <span className="min-w-0 flex-[1_1_7rem] wrap-anywhere">
            <span className="block font-medium">{title}</span>
            <span className="block text-meta text-muted">{note}</span>
          </span>
        </span>
        <Icon name="forward" size={16} />
      </>
    ),
  };
  return next.length === 1 ? (
    <AppLink href={settleUrl(next[0]!)} {...row} />
  ) : (
    <button type="button" onClick={onChoose} {...row} />
  );
}

/**
 * Where I stand in all groups. What I owe and what I get back stay apart, because no payment settles the
 * difference. Each leads to its only payment, or asks which one.
 */
export function HomeBalance({ groups }: { groups: Group[] }) {
  const t = useT(shared);
  const format = useFormat();
  const [choosing, setChoosing] = useState<NextPayment["iPay"] | null>(null);
  const next = nextPayments(groups);
  const mine = next.filter(({ iPay }) => iPay);
  const others = next.filter(({ iPay }) => !iPay);
  const totals = sumTotals(groups);
  const back = totals.filter((total) => total.back > 0);
  const count = (list: NextPayment[]) => t("payments", { count: list.length });
  const [first] = mine;
  const [other] = others;
  const step =
    first && mine.length === 1
      ? {
          text: t("settleWith", { name: first.person.name }),
          note: placeOf(first),
          href: settleUrl(first),
        }
      : {
          text: t("settleUp"),
          note: count(mine),
          onClick: () => setChoosing(true),
        };
  const isOne = others.length === 1;
  return (
    <>
      <BalanceDisplay
        totals={first ? totals.map((total) => ({ ...total, back: 0 })) : back}
        step={first && step}
      />
      {other && (
        <Incoming
          next={others}
          onChoose={() => setChoosing(false)}
          title={
            first ? (
              <span className="text-plus">
                {t("getBack")}{" "}
                {format.list(
                  back.map(({ back, currency }) =>
                    format.money(back, currency),
                  ),
                )}
              </span>
            ) : isOne ? (
              t("settleWith", { name: other.person.name })
            ) : (
              t("settleUp")
            )
          }
          note={
            isOne
              ? (first ? `${other.person.name} · ` : "") + placeOf(other)
              : count(others)
          }
        />
      )}
      {choosing !== null && (
        <SettleNextDialog
          next={choosing ? mine : others}
          onClose={() => setChoosing(null)}
        />
      )}
    </>
  );
}
