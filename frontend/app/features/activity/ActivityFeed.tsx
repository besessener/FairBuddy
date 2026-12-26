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
import { Tag } from "../../components/Tag";
import {
  useActions,
  useAppState,
  useHeldGroup,
  useResource,
} from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import type { Activity, ApiClient, Group, GroupId } from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import { defaultColor } from "../../lib/domain/limits";
import { categories, colors, common, kinds } from "../../lib/i18n/messages";
import { activityUrl, groupUrl } from "../../lib/urls";
import { preparePush } from "../notifications/offer";
import { PushOffer } from "../notifications/PushOffer";
import { shownChanges } from "./changes";
import {
  byDay,
  extended,
  type Feed,
  folded,
  readBy,
  refreshed,
  restorable,
  unreadIds,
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
          <strong key={index} className="font-medium">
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
    <ul className="mt-1 stack-0.5 text-meta">
      {changes.map(({ field, values }) => (
        <li
          key={field}
          className="flex flex-wrap items-center gap-x-1.5 wrap-anywhere"
        >
          <span className="text-muted">{t(field)}</span>
          {values && (
            <>
              <span className="text-muted">{values.from}</span>
              <Icon name="arrow" size={16} />
              <span className="sr-only">{t("to")}</span>
              <span className="font-medium">{values.to}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

function Subject({ activity, group }: { activity: Activity; group: Group }) {
  const subject = subjectOf(activity, group);
  if (!subject) return <Icon name="repeat" size={16} />;
  const member = group.members.find(({ id }) => id === subject.id);
  return (
    <Avatar
      name={subject.name}
      emoji={member?.emoji ?? null}
      color={member?.color ?? defaultColor(subject.id)}
      imageId={member?.imageId}
      size={18}
    />
  );
}

/** From this width of the feed on a row is one line: face, sentence, group and time, amount. */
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
  // Most of the feed is new entries, so in two lines these begin with the title. Read aloud it is the sentence.
  const isAdded =
    activity.type === "entry.created" && entry?.kind !== "payment";
  const whole = <Sentence activity={activity} group={group} />;
  const sentence = isAdded ? (
    <>
      <span className="sr-only feed:not-sr-only">{whole}</span>
      <span aria-hidden="true" className="font-medium feed:hidden">
        {titleOf(activity)}
      </span>
    </>
  ) : (
    whole
  );
  const by = () => {
    const { actor } = activity;
    if (!actor) return t("byItself");
    return actor.id === group.me
      ? t("byMe")
      : t("byOther", { actor: actor.name });
  };

  return (
    <li
      tabIndex={-1}
      className="relative py-2.5 outline-none feed:grid feed:min-h-10 feed:grid-cols-[1.125rem_minmax(0,1fr)_auto_7rem] feed:items-center feed:gap-x-3 feed:py-2 feed:*:col-start-2"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 feed:contents">
        <p className="min-w-0 flex-[1_1_9rem] wrap-anywhere feed:col-start-2">
          {isNew && <span className="sr-only">{t("unread")}: </span>}
          {isThere && entry ? (
            <AppLink
              href={groupUrl({ g: group.id, e: entry.id })}
              className="after:absolute after:inset-x-0 after:inset-y-0 hover:underline"
            >
              {sentence}
            </AppLink>
          ) : (
            sentence
          )}
          {isNew && (
            <>
              {/* Never alone on the next line. */}
              {"\u00A0"}
              <Tag className="ml-1 inline-block align-middle">
                {t("unread")}
              </Tag>
            </>
          )}
        </p>
        {amount && (
          <Money
            amount={amount.amount}
            currency={amount.currency}
            className={`ml-auto font-medium feed:col-start-4 feed:row-start-1 ${canRestore ? "text-muted line-through" : ""}`}
          />
        )}
      </div>
      <Changes activity={activity} />
      <div className="mt-1 flex items-center gap-1.5 text-meta text-muted feed:contents feed:*:row-start-1">
        <Subject activity={activity} group={group} />
        <p className="min-w-0 wrap-anywhere feed:col-start-3 feed:flex feed:max-w-64">
          {isAdded && (
            <span aria-hidden="true" className="feed:hidden">
              {by()}
              {" · "}
            </span>
          )}
          {showsGroup && (
            <>
              <span title={group.name} className="feed:truncate">
                {group.name}
              </span>
              <span className="whitespace-pre">{" · "}</span>
            </>
          )}
          <span className="flex-none">{format.time(activity.at)}</span>
        </p>
      </div>
      {canRestore && (
        <div className="min-h-11">
          <Restore activity={activity} title={titleOf(activity)} />
        </div>
      )}
    </li>
  );
}

/** Pages that were loaded stay while the newest one comes again. */
function useFeed(
  groupId: GroupId | undefined,
  limit: number,
  isEverything: boolean,
) {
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
    const firstPage = async () => {
      const isOffered = isEverything && client.kind === "cloud";
      const [first] = await Promise.all([page(), isOffered && preparePush()]);
      return first;
    };
    const feed = held.current?.client === client ? held.current.feed : null;
    const isMore = wantsMore.current && feed?.next;
    wantsMore.current = false;
    try {
      const next = isMore
        ? extended(feed, await page(isMore))
        : refreshed(feed, await firstPage());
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
function useUnread(
  items: Activity[],
  isRead: boolean,
  hasOlder: boolean,
): ReadonlySet<string> {
  const { linkGroup } = useActions();
  const groups = useAppState((state) => state.groups);
  const [unread, setUnread] = useState<ReadonlySet<string>>(new Set());
  const found = unreadIds(items, groups).filter((id) => !unread.has(id));
  if (found.length > 0) setUnread(new Set([...unread, ...found]));

  const shown = isRead ? readBy(items, groups, hasOlder).join() : "";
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
  /** Of the days: h3 below a heading of its own. */
  heading?: "h2" | "h3";
}) => ReactNode = ({ groupId, limit, heading: Day = "h2" }) => {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const isEverything = !groupId && !limit;
  const { status, data, reload, more, loadMore } = useFeed(
    groupId,
    limit ?? PAGE,
    isEverything,
  );
  const groups = useAppState((state) => state.groups);
  const items = (data?.items ?? []).filter((item) => item.groupId in groups);
  const unread = useUnread(items, !limit, Boolean(data?.next));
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
      // The room above is that of the month.
      <div className="pt-7">
        <div className="border-t">
          <SkeletonRows rows={Math.min(limit ?? 6, 6)} />
        </div>
      </div>
    );
  }
  if (count === 0) {
    return <EmptyState title={t("emptyTitle")} body={t("emptyBody")} />;
  }
  const deleted = restorable(items);
  const today = todayLocal();
  const isNews = items.some(
    ({ actor, groupId }) => actor && actor.id !== groups[groupId]!.me,
  );
  return (
    <div className="@container/feed">
      {isEverything && <PushOffer isWanted={isNews} />}
      {byDay(folded(items).slice(0, limit)).map(
        ({ day, items }, index, days) => {
          const month = day.slice(0, 7);
          return (
            <section key={day}>
              {!days[index - 1]?.day.startsWith(month) && (
                <p
                  aria-hidden="true"
                  className={`${index > 0 ? "mt-3" : ""} pb-2 text-meta text-muted`}
                >
                  {format.date(day, "month")}
                </p>
              )}
              <div className="flex border-t">
                <Day className="w-12 flex-none pt-2.5 feed:flex feed:w-20 feed:items-baseline feed:gap-1.5 feed:pt-2">
                  <span className="sr-only">{format.date(day)}</span>
                  <span aria-hidden="true" className="block text-go">
                    {Number(day.slice(8))}
                  </span>
                  <span
                    aria-hidden="true"
                    className="block text-meta text-muted"
                  >
                    {day === today
                      ? format.date(day)
                      : format.date(day, "weekday")}
                  </span>
                </Day>
                <ul className="min-w-0 flex-1">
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
              </div>
            </section>
          );
        },
      )}
      {more === "failed" && (
        <p role="alert" className="pt-2 text-meta">
          {t("moreFailed")}
        </p>
      )}
      {data.next && (
        <div className="py-2">
          {limit ? (
            <AppLink
              href={
                groupId
                  ? groupUrl({ g: groupId, view: "activity" })
                  : activityUrl()
              }
              className="word"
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
    </div>
  );
};
