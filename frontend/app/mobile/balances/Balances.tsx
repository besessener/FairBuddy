"use client";

import dynamic from "next/dynamic";
import { useEffect, useEffectEvent, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Avatar } from "../../components/Avatar";
import { BalanceLine } from "../../components/BalanceLine";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { TransferList } from "../../components/TransferList";
import { useT } from "../../hooks/i18n";
import { balancesOf } from "../../lib/balances";
import type { Entry, Group, MemberId } from "../../lib/client";
import { transfers } from "../../lib/domain/transfers";
import { common, views } from "../../lib/i18n/messages";
import { whoseTurn } from "../../lib/turn";
import { groupUrl } from "../../lib/urls";
import { messages } from "./messages";

const MemberAudit = dynamic(
  () =>
    import("../../features/member/MemberAudit").then(
      (module) => module.MemberAudit,
    ),
  { ssr: false },
);
const ReminderDialog = dynamic(
  () =>
    import("../../features/settle/ReminderDialog").then(
      (module) => module.ReminderDialog,
    ),
  { ssr: false },
);

/** Opens the editor with whoever should pay next. */
function Turn({ group, entries }: { group: Group; entries: Entry[] }) {
  const t = useT(messages);
  const next = whoseTurn(group, entries);
  const member = group.members.find(({ id }) => id === next);
  if (!member) return null;
  return (
    <AppLink
      href={groupUrl({
        g: group.id,
        view: "balances",
        new: true,
        payer: member.id,
      })}
      overlay="push"
      className="flex min-h-15 items-center gap-3 border-y py-2"
    >
      <Avatar {...member} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium wrap-anywhere">
          {member.id === group.me
            ? t("turnYou")
            : t("turn", { name: member.name })}
        </span>
        <span className="block text-meta text-muted">
          {t(member.id === group.me ? "turnHintYou" : "turnHint")}
        </span>
      </span>
      <Icon name="forward" size={16} />
    </AppLink>
  );
}

/** Who stands where, and the fewest payments that make everybody even. */
export function Balances({
  group,
  entries,
  onShown,
}: {
  group: Group;
  entries: Entry[];
  onShown: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const v = useT(views);
  const [audited, setAudited] = useState<MemberId | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const shown = useEffectEvent(onShown);
  useEffect(() => shown(), []);
  const payments = transfers(balancesOf(group));
  const person = group.members.find(({ id }) => id === audited);

  return (
    <div className="stack-8 pt-2">
      <section aria-label={v("balances")}>
        <BalanceLine group={group} onSelect={setAudited} />
      </section>
      {payments.length === 0 && (
        <p className="text-muted">{t("settledBody")}</p>
      )}
      {payments.length > 0 && (
        <section aria-labelledby="fewest">
          <h2 id="fewest" tabIndex={-1} className="scroll-mt-16 text-head">
            {t("whoPays")}
          </h2>
          <p className="mb-1 text-meta text-muted">{t("whoPaysHint")}</p>
          <TransferList group={group} transfers={payments} limit={5} />
        </section>
      )}
      <Turn group={group} entries={entries} />
      <div className="flex flex-wrap gap-x-6">
        <AppLink
          href={groupUrl({ g: group.id, view: "balances", settle: true })}
          overlay="push"
          className="word"
        >
          {t("otherPayment")}
        </AppLink>
        {payments.length > 0 && (
          <Button onClick={() => setIsSharing(true)}>{t("summary")}</Button>
        )}
      </div>
      {person && (
        <Dialog
          title={person.id === group.me ? c("you") : person.name}
          onClose={() => setAudited(null)}
        >
          <MemberAudit group={group} member={person.id} entries={entries} />
        </Dialog>
      )}
      {isSharing && (
        <ReminderDialog
          group={group}
          member="all"
          amount={0}
          onClose={() => setIsSharing(false)}
        />
      )}
    </div>
  );
}
