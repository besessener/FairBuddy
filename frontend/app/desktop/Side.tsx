"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useState } from "react";

import { AppLink } from "../components/AppLink";
import { Avatar } from "../components/Avatar";
import { BalanceLine } from "../components/BalanceLine";
import { Boundary } from "../components/Boundary";
import { GroupBalance } from "../components/GroupBalance";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { SkeletonRows } from "../components/SkeletonRows";
import { TransferList } from "../components/TransferList";
import { messages as shared } from "../components/balances/messages";
import { useT } from "../hooks/i18n";
import { useMedia } from "../hooks/media";
import { balancesOf } from "../lib/balances";
import type { Entry, Group, MemberId } from "../lib/client";
import { transfers } from "../lib/domain/transfers";
import { common, views } from "../lib/i18n/messages";
import { whoseTurn } from "../lib/turn";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { Panel } from "./Desk";
import { messages } from "./messages";
import { givePayer } from "./payer";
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
  const next = whoseTurn(group, entries);
  const member = group.members.find(({ id }) => id === next);
  if (!member) return null;
  const isMe = member.id === group.me;
  return (
    <AppLink
      href={groupUrl({ ...withoutOverlay(url), new: true, payer: member.id })}
      overlay={url.e || url.new ? "replace" : "push"}
      onClick={url.new && !url.copy ? () => givePayer(member.id) : undefined}
      className="flex min-h-13 items-center gap-3 border-y py-1.5 hover:bg-wash focus-visible:-outline-offset-3"
    >
      <Avatar {...member} size={28} />
      <span className="min-w-0 flex-1">
        <span className="block wrap-anywhere">
          {isMe ? t("turnYou") : t("turn", { name: member.name })}
        </span>
        <span className="block text-meta text-muted">
          {t(isMe ? "turnHintYou" : "turnHint")}
        </span>
      </span>
      <span className="text-muted">
        <Icon name="forward" size={16} />
      </span>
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
    <div className="stack-8">
      <BalanceLine group={group} onSelect={onSelect} />
      {payments.length > 0 && (
        <div>
          <h3 className="mb-3 text-head">{s("whoPays")}</h3>
          <TransferList group={group} transfers={payments} limit={5} />
        </div>
      )}
      {group.members.length > 1 && (
        <div>
          <Turn {...props} />
          <AppLink
            href={groupUrl({
              ...withoutOverlay(props.url),
              settle: true,
              payer: group.me,
            })}
            overlay="push"
            className="word"
          >
            {t("otherPayment")}
          </AppLink>
        </div>
      )}
    </div>
  );
}

/** Balances and, after a click on a person, what is behind their number. */
export function BalancesPanel(props: Props) {
  const { group, entries } = props;
  const c = useT(common);
  const v = useT(views);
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
    <Panel
      title={v("balances")}
      focusKey={audit ?? undefined}
      lead={
        <GroupBalance
          group={group}
          url={withoutOverlay(props.url)}
          max={4.6}
          // Next to the editor, whose "Save" is what to do now.
          quiet={Boolean(props.url.new || props.url.edit)}
        />
      }
    >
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
      <ActivityFeed groupId={props.group.id} limit={10} heading="h3" />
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
