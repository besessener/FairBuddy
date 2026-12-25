"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";

import { Avatar } from "../components/Avatar";
import { PageBar } from "../components/PageBar";
import { SkeletonRows } from "../components/SkeletonRows";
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
  const everybody = people(Object.values(groups), []);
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
                />
              )
            }
            focusKey={key}
            onClose={close}
          >
            <FriendPanel person={key} />
          </Panel>
        ) : (
          everybody.length > 0 && (
            <Panel title={t("noFriend")}>
              <p className="text-muted">{t("pickFriend")}</p>
            </Panel>
          )
        )
      }
    >
      <PageBar title={t("friends")} />
      <FriendList selected={key ?? undefined} />
    </Desk>
  );
}
