"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";

import { Avatar } from "../components/Avatar";
import { PageBar } from "../components/PageBar";
import { SkeletonRows } from "../components/SkeletonRows";
import { AddFriend } from "../features/friends/AddFriend";
import { useAppState } from "../hooks/data";
import { useT } from "../hooks/i18n";
import { useGo } from "../hooks/screen";
import { people } from "../lib/people";
import { friendUrl } from "../lib/urls";
import { Desk, Panel } from "./Desk";
import { messages } from "./messages";
import { useCommands } from "./useCommands";
import { loadFriend, loadFriends } from "./preload";

const FriendList = dynamic(
  () => loadFriends().then((module) => module.FriendList),
  { ssr: false, loading: () => <SkeletonRows rows={5} /> },
);
const FriendPanel = dynamic(
  () => loadFriend().then((module) => module.FriendPanel),
  { ssr: false, loading: () => <SkeletonRows rows={5} /> },
);

export function FriendsDesk() {
  const t = useT(messages);
  const go = useGo();
  const groups = useAppState((state) => state.groups);
  const hidden = useAppState((state) => state.profile?.hidden);
  const everybody = people(Object.values(groups), []);
  // Without anybody on the list the page itself asks for the first one.
  const isListed = people(Object.values(groups), hidden ?? []).length > 0;
  const key = useSearchParams().get("f");
  const person = everybody.find((other) => other.key === key);
  const close = () => void go(friendUrl());
  useCommands({ close: key ? close : undefined });
  return (
    <Desk
      side={
        key ? (
          <Panel
            key={key}
            title={person?.name ?? t("friends")}
            mark={
              person && (
                <Avatar
                  name={person.name}
                  emoji={person.emoji}
                  color={person.color}
                  imageId={person.imageId}
                />
              )
            }
            focusKey={key}
            onClose={close}
          >
            <FriendPanel person={key} />
          </Panel>
        ) : (
          isListed && (
            <Panel title={t("noFriend")}>
              <p className="text-muted">{t("pickFriend")}</p>
            </Panel>
          )
        )
      }
    >
      <PageBar
        title={t("friends")}
        actions={isListed && <AddFriend icon="plus" className="px-3" />}
      />
      {/* What is chosen reaches the edges of the column. */}
      <div className="[--m:var(--gutter)]">
        <FriendList selected={key ?? undefined} />
      </div>
    </Desk>
  );
}
