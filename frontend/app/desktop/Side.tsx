"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useState } from "react";

import { AppLink } from "../components/AppLink";
import { BalanceDisplay } from "../components/BalanceDisplay";
import { BalanceLine } from "../components/BalanceLine";
import { Boundary } from "../components/Boundary";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { SkeletonRows } from "../components/SkeletonRows";
import { TransferList } from "../components/TransferList";
import { messages as shared } from "../components/balances/messages";
import { useT } from "../hooks/i18n";
import { useMedia } from "../hooks/media";
import { balancesOf, totalsOf } from "../lib/balances";
import type { Entry, Group, MemberId } from "../lib/client";
import { transfers } from "../lib/domain/transfers";
import { common } from "../lib/i18n/messages";
import { whoseTurn } from "../lib/turn";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { Panel } from "./Desk";
import { messages } from "./messages";
import { loadActivity, loadEditor, loadEntry, loadMember } from "./preload";

const loading = () => <SkeletonRows rows={4} />;
const EditorPanel = dynamic(
  () => loadEditor().then((module) => module.EditorPanel),
  { ssr: false },
);
const EntryPanel = dynamic(
  () => loadEntry().then((module) => module.EntryPanel),
  { ssr: false },
);
const MemberAudit = dynamic(
  () => loadMember().then((module) => module.MemberAudit),
  { ssr: false, loading },
);
const ActivityFeed = dynamic(
  () => loadActivity().then((module) => module.ActivityFeed),
  { ssr: false, loading },
);

/** From here on the balances have a column of their own. */
export const WIDE = "(min-width: 112rem)";

interface Props {
  group: Group;
  entries: Entry[];
  url: GroupUrl;
}

function Turn({ group, entries, url }: Props) {
  const t = useT(messages);
  const c = useT(common);
  const next = whoseTurn(group, entries);
  const member = group.members.find(({ id }) => id === next);
  if (!member) return null;
  return (
    <AppLink
      href={groupUrl({ ...withoutOverlay(url), new: true, payer: member.id })}
      overlay={url.e || url.new ? "replace" : "push"}
      className="flex min-h-11 items-center gap-2 rounded-control text-[0.9375rem] font-medium hover:underline"
    >
      <Icon name="repeat" size={16} />
      {t("turn", { name: member.id === group.me ? c("you") : member.name })}
    </AppLink>
  );
}

function Balances({
  onSelect,
  ...props
}: Props & { onSelect: (member: MemberId) => void }) {
  const { group } = props;
  const t = useT(messages);
  const s = useT(shared);
  const payments = transfers(balancesOf(group));
  return (
    <div className="space-y-6">
      <div>
        <BalanceDisplay
          totals={totalsOf(group)}
          size="panel"
          others={payments.length}
        />
        <Turn {...props} />
      </div>
      <BalanceLine group={group} onSelect={onSelect} />
      {payments.length > 0 && (
        <div>
          <h3 className="text-label text-muted-foreground">{s("whoPays")}</h3>
          <TransferList group={group} transfers={payments} limit={5} />
        </div>
      )}
      {group.members.length > 1 && (
        <AppLink
          href={groupUrl({
            ...withoutOverlay(props.url),
            settle: true,
            payer: group.me,
          })}
          overlay="push"
          className="button button-quiet min-h-10 w-full text-[0.9375rem]"
        >
          {t("otherPayment")}
        </AppLink>
      )}
    </div>
  );
}

/** Balances and, after a click on a person, what is behind their number. */
export function BalancesPanel(props: Props) {
  const { group, entries } = props;
  const t = useT(messages);
  const c = useT(common);
  const [audit, setAudit] = useState<MemberId | null | "back">(null);
  const member = group.members.find(({ id }) => id === audit);
  if (member) {
    return (
      <Panel
        title={member.id === group.me ? c("you") : member.name}
        focusKey={member.id}
        onBack={
          <IconButton
            icon="back"
            label={c("back")}
            onClick={() => setAudit("back")}
          />
        }
      >
        <MemberAudit group={group} member={member.id} entries={entries} />
      </Panel>
    );
  }
  return (
    <Panel title={t("balances")} focusKey={audit ?? undefined}>
      <Balances {...props} onSelect={setAudit} />
    </Panel>
  );
}

function Idle(props: Props) {
  const t = useT(messages);
  const wide = useMedia(WIDE);
  if (!wide) return <BalancesPanel {...props} />;
  return (
    <Panel title={t("latest")}>
      <ActivityFeed groupId={props.group.id} limit={10} />
    </Panel>
  );
}

/** Beside the main column: the editor, the open entry, or what is always worth a look. */
export function Side({
  onClose,
  ...props
}: Props & { onClose: () => void }): ReactNode {
  const { group, url } = props;
  const { e, edit } = url;
  const isNew = Boolean(url.new);
  const kind = isNew ? "new" : e ? (edit ? "edit" : "entry") : "idle";

  switch (kind) {
    case "new":
    case "edit":
      return (
        <Boundary key={`${kind}${e}${url.copy}`}>
          <EditorPanel group={group} url={url} onClose={onClose} />
        </Boundary>
      );
    case "entry":
      return (
        <Boundary key={kind}>
          <EntryPanel {...props} onClose={onClose} />
        </Boundary>
      );
    default:
      return <Idle {...props} />;
  }
}
