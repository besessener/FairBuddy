"use client";

import { useSearchParams } from "next/navigation";
import { use } from "react";
import { browser } from "react-dom";

import { PageBar } from "../../components/PageBar";
import { FriendList } from "../../features/friends/FriendList";
import { FriendPanel } from "../../features/friends/FriendPanel";
import { useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useLayout, useTitle } from "../../hooks/screen";
import { getDesktop } from "../../lib/layouts";
import { people } from "../../lib/people";
import { friendUrl } from "../../lib/urls";
import { Column } from "../Column";
import { messages } from "../messages";
import { FriendsSkeleton } from "./FriendsSkeleton";

export function FriendsPage() {
  use(browser());
  const t = useT(messages);
  const layout = useLayout();
  const person = useSearchParams().get("f");
  const groups = useAppState((state) => state.groups);
  const name = people(Object.values(groups), []).find(
    ({ key }) => key === person,
  )?.name;
  useTitle(name ?? t("friends"));

  if (!layout) return <FriendsSkeleton />;
  if (layout === "desktop") {
    const { FriendsDesk } = getDesktop();
    return <FriendsDesk />;
  }
  return (
    <Column>
      {person ? (
        <>
          <PageBar title={name ?? t("friends")} backHref={friendUrl()} />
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
