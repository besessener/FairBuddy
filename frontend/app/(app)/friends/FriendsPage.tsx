"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { use, useEffect, useRef } from "react";
import { browser } from "react-dom";

import { Avatar } from "../../components/Avatar";
import { PageBar } from "../../components/PageBar";
import { SkeletonRows } from "../../components/SkeletonRows";
import { FriendList } from "../../features/friends/FriendList";
import { useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useLayout, useTitle } from "../../hooks/screen";
import { getDesktop } from "../../lib/layouts";
import { people } from "../../lib/people";
import { friendUrl } from "../../lib/urls";
import { Column } from "../Column";
import { messages } from "../messages";
import { FriendsSkeleton } from "./FriendsSkeleton";

const FriendPanel = dynamic(
  () =>
    import("../../features/friends/FriendPanel").then(
      (module) => module.FriendPanel,
    ),
  { ssr: false, loading: () => <SkeletonRows rows={3} /> },
);

/** On a phone the list and a person are two screens of one route, which `RouteFocus` cannot tell apart. */
function useScreenFocus(screen: string | null, isPhone: boolean): void {
  const last = useRef(screen);
  useEffect(() => {
    if (last.current === screen) return;
    last.current = screen;
    if (!isPhone) return;
    const title = document.querySelector<HTMLElement>("main h1");
    title?.setAttribute("tabindex", "-1");
    title?.focus({ preventScroll: true });
  }, [screen, isPhone]);
}

export function FriendsPage() {
  use(browser());
  const t = useT(messages);
  const layout = useLayout();
  const person = useSearchParams().get("f");
  const groups = useAppState((state) => state.groups);
  const friend = people(Object.values(groups), []).find(
    ({ key }) => key === person,
  );
  const name = friend?.name;
  useTitle(name ?? t("friends"));
  useScreenFocus(person, layout === "mobile");

  if (!layout) return <FriendsSkeleton />;
  if (layout === "desktop") {
    const { FriendsDesk } = getDesktop();
    return <FriendsDesk />;
  }
  return (
    <Column>
      {person ? (
        <>
          <PageBar
            title={name ?? t("friends")}
            mark={
              friend && (
                <Avatar
                  name={friend.name}
                  emoji={friend.emoji}
                  color={friend.color}
                />
              )
            }
            backHref={friendUrl()}
          />
          <FriendPanel person={person} />
        </>
      ) : (
        <>
          <PageBar title={t("friends")} />
          <FriendList />
        </>
      )}
    </Column>
  );
}
