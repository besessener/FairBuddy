"use client";

import dynamic from "next/dynamic";
import { Suspense, useSyncExternalStore } from "react";

import { AppLink } from "../components/AppLink";
import { Brand } from "../components/Header";
import { Icon, type IconName } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { useT } from "../hooks/i18n";
import { useGroupUrl } from "../hooks/screen";
import { modKey } from "../lib/keys";
import { openPalette } from "../lib/palette";
import { toggleNav } from "../lib/prefs";
import { groupsUrl } from "../lib/urls";
import { messages } from "./messages";
import {
  type AddLink,
  ADD_ANYWHERE,
  addTo,
  PLACES,
  useCurrent,
  Word,
  CURRENT,
  ITEM,
} from "./places";

/** What the prerendered frame cannot hold, and phones never load. */
const GroupLinks = dynamic(
  () => import("./SideNavParts").then((module) => module.GroupLinks),
  { ssr: false },
);
const Account = dynamic(
  () => import("./SideNavParts").then((module) => module.Account),
  { ssr: false },
);

function Key({ children }: { children: string }) {
  return (
    <kbd
      aria-hidden="true"
      className="ml-auto hidden text-label text-muted-foreground nav-full:inline"
    >
      {children}
    </kbd>
  );
}

function Item({
  icon,
  word,
}: {
  icon: IconName;
  word: keyof typeof messages.en;
}) {
  return (
    <>
      <Icon name={icon} />
      <Word of={word} />
    </>
  );
}

function PlaceLink({ place }: { place: (typeof PLACES)[keyof typeof PLACES] }) {
  const current = useCurrent(place);
  return (
    <AppLink
      href={place.href()}
      aria-current={current}
      className={`${ITEM} ${current ? CURRENT : ""}`}
    >
      <Item icon={place.icon} word={place.word} />
    </AppLink>
  );
}

function AddButton({ add }: { add: AddLink }) {
  return (
    <AppLink
      {...add}
      aria-keyshortcuts="n"
      className="button button-primary min-h-12 w-12 flex-none self-center px-0 nav-full:w-full nav-full:px-4"
    >
      <Icon name="plus" />
      <span className="sr-only nav-full:not-sr-only">
        <Word of="newExpense" />
      </span>
    </AppLink>
  );
}

function AddHere() {
  return <AddButton add={addTo(useGroupUrl())} />;
}

const WIDE = "(min-width: 48rem)";
const subscribeWide = (listener: () => void) => {
  const query = matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

export function SideNav() {
  const isShown = useSyncExternalStore(
    subscribeWide,
    () => matchMedia(WIDE).matches,
    () => false,
  );
  const t = useT(messages);
  return (
    <nav
      aria-label="FairBuddy"
      className="sticky top-0 hidden h-dvh w-18 flex-none flex-col border-r bg-background md:flex print:hidden nav-full:w-60 min-[112rem]:nav-full:w-66"
    >
      <div className="flex flex-none flex-col items-center gap-2 px-2 pt-3 pb-2 nav-full:items-stretch">
        <div className="flex items-center justify-between nav-full:pl-2">
          <AppLink
            href={groupsUrl()}
            className="inline-flex min-h-11 items-center rounded-control"
          >
            <span className="*:gap-2 [&_.wordmark]:sr-only nav-full:[&_.wordmark]:not-sr-only">
              <Brand />
            </span>
          </AppLink>
          <span className="hidden nav-full:block">
            <IconButton
              icon="sidebar"
              label={t("sidebar")}
              shortcut="B"
              onClick={toggleNav}
            />
          </span>
        </div>
        <Suspense fallback={<AddButton add={ADD_ANYWHERE} />}>
          <AddHere />
        </Suspense>
        <button
          type="button"
          onClick={openPalette}
          aria-keyshortcuts="Control+k Meta+k"
          className={`${ITEM} hidden lg:flex`}
        >
          <Item icon="search" word="search" />
          {isShown && <Key>{`${modKey(navigator.platform)} K`}</Key>}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
        <div className="space-y-0.5">
          <PlaceLink place={PLACES.groups} />
          <PlaceLink place={PLACES.activity} />
          <PlaceLink place={PLACES.friends} />
        </div>
        <div className="mt-4 mb-1 flex items-center justify-center nav-full:justify-between nav-full:pl-3">
          <h2 className="sr-only text-label text-muted-foreground nav-full:not-sr-only">
            <Word of="home" />
          </h2>
          <AppLink
            href={groupsUrl({ create: true })}
            title={t("newGroup")}
            className="icon-button"
          >
            <Icon name="plus" />
            <span className="sr-only">
              <Word of="newGroup" />
            </span>
          </AppLink>
        </div>
        {isShown && (
          <Suspense>
            <GroupLinks />
          </Suspense>
        )}
      </div>
      {isShown && <Account />}
      <span className="hidden justify-center pb-2 lg:flex nav-full:hidden">
        <IconButton
          icon="sidebar"
          label={t("sidebar")}
          shortcut="B"
          onClick={toggleNav}
        />
      </span>
    </nav>
  );
}
