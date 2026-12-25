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
import { common } from "../../lib/i18n/messages";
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
      className="flex min-h-14 items-center gap-3 rounded-card bg-card px-4 py-2 card-lift"
    >
      <Avatar {...member} size={28} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold wrap-anywhere">
          {member.id === group.me
            ? t("turnYou")
            : t("turn", { name: member.name })}
        </span>
        <span className="block text-small text-muted-foreground">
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
  const [audited, setAudited] = useState<MemberId | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const shown = useEffectEvent(onShown);
  useEffect(() => shown(), []);
  const payments = transfers(balancesOf(group));
  const person = group.members.find(({ id }) => id === audited);

  return (
    <div className="space-y-6">
      <section
        aria-label={t("balances")}
        className="rounded-card bg-card px-4 card-lift"
      >
        <BalanceLine group={group} onSelect={setAudited} />
      </section>
      {payments.length === 0 && (
        <p className="text-center text-muted-foreground">{t("settledBody")}</p>
      )}
      {payments.length > 0 && (
        <section aria-labelledby="fewest">
          <h2 id="fewest" tabIndex={-1} className="scroll-mt-2 text-title">
            {t("whoPays")}
          </h2>
          <p className="mb-2 text-small text-muted-foreground">
            {t("whoPaysHint")}
          </p>
          <div className="rounded-card bg-card px-4 card-lift">
            <TransferList group={group} transfers={payments} limit={5} />
          </div>
        </section>
      )}
      <Turn group={group} entries={entries} />
      <div className="flex flex-wrap gap-3">
        <AppLink
          href={groupUrl({ g: group.id, view: "balances", settle: true })}
          overlay="push"
          className="button grow"
        >
          <Icon name="transfer" />
          {t("otherPayment")}
        </AppLink>
        {payments.length > 0 && (
          <Button
            icon="share"
            className="grow"
            onClick={() => setIsSharing(true)}
          >
            {t("summary")}
          </Button>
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
