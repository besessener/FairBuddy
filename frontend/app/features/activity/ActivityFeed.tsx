"use client";

import dynamic from "next/dynamic";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { AppLink } from "../../components/AppLink";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { ErrorBlock } from "../../components/ErrorBlock";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { SkeletonRows } from "../../components/SkeletonRows";
import {
  useActions,
  useAppState,
  useHeldGroup,
  useResource,
} from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import type { Activity, ApiClient, Group, GroupId } from "../../lib/client";
import { defaultColor } from "../../lib/domain/limits";
import { categories, colors, common, kinds } from "../../lib/i18n/messages";
import { activityUrl, groupUrl } from "../../lib/urls";
import { shownChanges } from "./changes";
import {
  byDay,
  extended,
  type Feed,
  folded,
  refreshed,
  restorable,
  unreadIds,
  wholeShown,
} from "./feed";
import { messages } from "./messages";
import { sentenceOf, subjectOf } from "./sentence";

const EmptyState = dynamic(
  () =>
    import("../../components/EmptyState").then((module) => module.EmptyState),
  { ssr: false },
);
const Restore = dynamic(
  () => import("./Restore").then((module) => module.Restore),
  { ssr: false },
);

const PAGE = 30;
/** Cannot be part of a name, so it can mark where one starts and ends. */
const MARK = "\u0001";

function useTitleOf() {
  const c = useT(categories);
  const k = useT(kinds);
  return ({ entry, rule }: Activity) => {
    const category = entry?.category ?? rule?.category;
    return (
      entry?.title ||
      rule?.title ||
      (category ? c(category) : k(entry?.kind ?? "expense"))
    );
  };
}

function Sentence({ activity, group }: { activity: Activity; group: Group }) {
  const t = useT(messages);
  const titleOf = useTitleOf();
  const { key, count, ...names } = sentenceOf(activity, group);
  const strong = (name: string) => MARK + name + MARK;
  const text = t(key, {
    count,
    actor: strong(names.actor),
    member: strong(names.member),
    from: strong(names.from),
    to: strong(names.to),
    payer: strong(names.payer),
    payee: strong(names.payee),
    title: strong(titleOf(activity)),
  });
  return (
    <>
      {text.split(MARK).map((part, index) =>
        index % 2 === 1 ? (
          <strong key={index} className="font-semibold">
            {part}
          </strong>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Changes({ activity }: { activity: Activity }) {
  const t = useT(messages);
  const category = useT(categories);
  const kind = useT(kinds);
  const color = useT(colors);
  const format = useFormat();
  // The sentence itself says who is called what now.
  if (activity.type === "member.renamed") return null;
  const changes = shownChanges(activity, {
    money: (amount, currency) => format.money(amount, currency),
    date: (date) => format.date(date),
    category,
    color,
    kind,
  });
  if (changes.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-small">
      {changes.map(({ field, values }) => (
        <li
          key={field}
          className="flex flex-wrap items-center gap-x-1.5 wrap-anywhere"
        >
          <span className="text-muted-foreground">{t(field)}</span>
          {values && (
            <>
              <span className="text-muted-foreground">{values.from}</span>
              <Icon name="arrow" size={16} />
              <span className="sr-only">{t("to")}</span>
              <span className="font-semibold">{values.to}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function Subject({ activity, group }: { activity: Activity; group: Group }) {
  const subject = subjectOf(activity, group);
  if (!subject) {
    return (
      <span className="grid size-10 flex-none place-items-center rounded-full bg-muted">
        <Icon name="repeat" />
      </span>
    );
  }
  const member = group.members.find(({ id }) => id === subject.id);
  return (
    <Avatar
      name={subject.name}
      emoji={member?.emoji ?? null}
      color={member?.color ?? defaultColor(subject.id)}
    />
  );
}

function Row({
  activity,
  group,
  isNew,
  canRestore,
  showsGroup,
}: {
  activity: Activity;
  group: Group;
  isNew: boolean;
  canRestore: boolean;
  showsGroup: boolean;
}) {
  const t = useT(messages);
  const format = useFormat();
  const titleOf = useTitleOf();
  const { entry, rule } = activity;
  const amount = entry ?? rule;
  const { complete } = useHeldGroup(group.id);
  const entries = useAppState((state) => state.entries[group.id]);
  // Until all entries are here nobody knows whether this one is gone; the group will tell.
  const isThere =
    entry !== null && !canRestore && (!complete || entry.id in (entries ?? {}));
  const sentence = <Sentence activity={activity} group={group} />;

  return (
    <li tabIndex={-1} className="relative flex gap-3 py-3 outline-none">
      <span className="relative flex-none self-start @max-[12rem]:hidden">
        <Subject activity={activity} group={group} />
        {isNew && (
          <span
            aria-hidden="true"
            className="absolute top-0 -right-0.5 size-3 rounded-full border-2 border-card bg-negative"
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="min-w-0 flex-[1_1_9rem] text-body wrap-anywhere">
            {isNew && <span className="sr-only">{t("unread")}: </span>}
            {isThere && entry ? (
              <AppLink
                href={groupUrl({ g: group.id, e: entry.id })}
                className="rounded-tag after:absolute after:inset-x-[-1rem] after:inset-y-0 hover:underline"
              >
                {sentence}
              </AppLink>
            ) : (
              sentence
            )}
          </p>
          {amount && (
            <Money
              amount={amount.amount}
              currency={amount.currency}
              className={`text-row ${canRestore ? "text-muted-foreground line-through" : ""}`}
            />
          )}
        </div>
        <Changes activity={activity} />
        <p className="mt-0.5 text-small text-muted-foreground">
          {showsGroup && <span aria-hidden="true">{group.emoji} </span>}
          {showsGroup && `${group.name} · `}
          {format.time(activity.at)}
        </p>
        {canRestore && (
          <div className="mt-2 min-h-11">
            <Restore activity={activity} title={titleOf(activity)} />
          </div>
        )}
      </div>
    </li>
  );
}

/** Pages that were loaded stay while the newest one comes again. */
function useFeed(groupId: GroupId | undefined, limit: number) {
  const held = useRef<{ client: ApiClient; feed: Feed } | null>(null);
  const wantsMore = useRef(false);
  const [more, setMore] = useState<"idle" | "loading" | "failed">("idle");

  const load = async (client: ApiClient, signal: AbortSignal) => {
    const page = (before?: string) => {
      const query = { limit, before };
      return groupId
        ? client.listGroupActivity(groupId, query, signal)
        : client.listActivity(query, signal);
    };
    const feed = held.current?.client === client ? held.current.feed : null;
    const isMore = wantsMore.current && feed?.next;
    wantsMore.current = false;
    try {
      const next = isMore
        ? extended(feed, await page(isMore))
        : refreshed(feed, await page());
      held.current = { client, feed: next };
      setMore("idle");
      return next;
    } catch (error) {
      if (isMore && !signal.aborted) {
        setMore("failed");
        return feed;
      }
      throw error;
    }
  };
  const resource = useResource(`activity:${groupId ?? "all"}:${limit}`, load);
  return {
    ...resource,
    more,
    loadMore: () => {
      wantsMore.current = true;
      setMore("loading");
      resource.reload();
    },
  };
}

/** Remembers what was new when it came, because looking at it makes it old. */
function useUnread(items: Activity[], isRead: boolean): ReadonlySet<string> {
  const { linkGroup } = useActions();
  const groups = useAppState((state) => state.groups);
  const [unread, setUnread] = useState<ReadonlySet<string>>(new Set());
  const found = unreadIds(items, groups).filter((id) => !unread.has(id));
  if (found.length > 0) setUnread(new Set([...unread, ...found]));

  const shown = isRead ? wholeShown(items, groups).join() : "";
  const markRead = useEffectEvent(() => {
    for (const id of shown.split(",").filter(Boolean)) {
      linkGroup(id, { seen: groups[id]?.activityCount });
    }
  });
  useEffect(() => markRead(), [shown]);
  return unread;
}

/** What happened, newest first: in one group or in all. With `limit` only the latest. */
export const ActivityFeed: (props: {
  groupId?: GroupId;
  limit?: number;
}) => ReactNode = ({ groupId, limit }) => {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const { status, data, reload, more, loadMore } = useFeed(
    groupId,
    limit ?? PAGE,
  );
  const groups = useAppState((state) => state.groups);
  const items = (data?.items ?? []).filter((item) => item.groupId in groups);
  const unread = useUnread(items, !limit);
  const count = items.length;
  const last = useRef(0);
  useEffect(() => {
    if (last.current > 0 && count > last.current) {
      announce(t("loaded", { count: count - last.current }));
    }
    last.current = count;
  }, [count, t]);

  if (!data) {
    if (status === "failed") {
      return <ErrorBlock title={c("loadFailed")} onRetry={reload} />;
    }
    return (
      <div className="mt-9 rounded-card bg-card px-4 card-lift">
        <SkeletonRows rows={Math.min(limit ?? 6, 6)} />
      </div>
    );
  }
  if (count === 0) {
    return <EmptyState title={t("emptyTitle")} body={t("emptyBody")} />;
  }
  const deleted = restorable(items);
  return (
    <>
      {byDay(folded(items).slice(0, limit)).map(({ day, items }) => (
        <section key={day}>
          <h2 className="flex min-h-9 items-end pb-2 text-label text-muted-foreground">
            {format.date(day)}
          </h2>
          <ul className="@container mb-3 divide-y overflow-hidden rounded-card bg-card px-4 card-lift">
            {items.map((activity) => (
              <Row
                key={activity.id}
                activity={activity}
                group={groups[activity.groupId]!}
                isNew={unread.has(activity.id)}
                canRestore={deleted.has(activity.id)}
                showsGroup={!groupId}
              />
            ))}
          </ul>
        </section>
      ))}
      {more === "failed" && (
        <p role="alert" className="pt-2 text-center text-small">
          {t("moreFailed")}
        </p>
      )}
      {data.next && (
        <div className="flex justify-center py-3">
          {limit ? (
            <AppLink
              href={
                groupId
                  ? groupUrl({ g: groupId, view: "activity" })
                  : activityUrl()
              }
              className="button button-quiet"
            >
              {t("showAll")}
            </AppLink>
          ) : (
            <Button busy={more === "loading"} onClick={loadMore}>
              {t("loadMore")}
            </Button>
          )}
        </div>
      )}
    </>
  );
};
