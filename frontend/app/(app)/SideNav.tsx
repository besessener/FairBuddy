"use client";

import dynamic from "next/dynamic";
import { type ReactNode, Suspense } from "react";

import { AppLink } from "../components/AppLink";
import { Brand } from "../components/Header";
import { Icon, type IconName } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { useLanguage, useT } from "../hooks/i18n";
import { useMedia } from "../hooks/media";
import { useGroupUrl } from "../hooks/screen";
import { focusAmount } from "../lib/forms/focusAmount";
import { modKey } from "../lib/keys";
import { openPalette } from "../lib/palette";
import { toggleNav } from "../lib/prefs";
import { groupsUrl } from "../lib/urls";
import { messages } from "./messages";
import { News } from "./News";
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
      className="ml-auto hidden text-meta font-normal text-muted nav-full:inline"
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
      <span className="nav-full:hidden">
        <Icon name={icon} />
      </span>
      <Word of={word} />
    </>
  );
}

function PlaceLink({
  place,
  children,
}: {
  place: (typeof PLACES)[keyof typeof PLACES];
  children?: ReactNode;
}) {
  const current = useCurrent(place);
  return (
    <AppLink
      href={place.href()}
      aria-current={current}
      className={`${ITEM} ${current ? CURRENT : ""}`}
    >
      <Item icon={place.icon} word={place.word} />
      {children}
    </AppLink>
  );
}

function AddButton({ add, onClick }: { add: AddLink; onClick?: () => void }) {
  return (
    <AppLink
      {...add}
      onClick={onClick}
      aria-keyshortcuts="n"
      className="edged grid h-14 w-full flex-none place-items-center bg-ink text-go text-ground focus-visible:-outline-offset-6 focus-visible:outline-ground nav-full:flex nav-full:items-center nav-full:justify-between nav-full:px-5"
    >
      <span className="nav-full:hidden">
        <Icon name="plus" size={24} />
      </span>
      <span className="sr-only nav-full:not-sr-only">
        <Word of="newExpense" />
      </span>
      <kbd
        aria-hidden="true"
        className="hidden text-meta font-normal nav-full:inline"
      >
        N
      </kbd>
    </AppLink>
  );
}

function AddHere() {
  const url = useGroupUrl();
  return (
    <AddButton add={addTo(url)} onClick={url?.new ? focusAmount : undefined} />
  );
}

export function SideNav() {
  const isShown = useMedia("(min-width: 48rem)");
  const t = useT(messages);
  const language = useLanguage();
  return (
    <nav
      aria-label="FairBuddy"
      className="sticky top-0 hidden max-h-dvh w-(--nav) flex-none flex-col border-r bg-ground md:flex print:hidden @container/nav"
    >
      <div className="flex flex-none flex-col items-center nav-full:items-stretch">
        <div className="flex h-14 items-center justify-between nav-full:pr-2 nav-full:pl-5">
          <AppLink
            href={groupsUrl()}
            className="inline-flex min-h-11 items-center"
          >
            {/* The rail cuts the name off; it stays the name of the link. */}
            <span className="w-6 overflow-hidden nav-full:w-full">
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
          className={`${ITEM} mt-2 hidden lg:flex`}
        >
          <Item icon="search" word="search" />
          {isShown && <Key>{`${modKey(navigator.platform, language)} K`}</Key>}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        <PlaceLink place={PLACES.groups} />
        <PlaceLink place={PLACES.activity}>
          <News className="absolute top-1 right-4 ml-auto nav-full:static" />
        </PlaceLink>
        <PlaceLink place={PLACES.friends} />
        <div className="mt-4 flex items-center justify-center nav-full:justify-between nav-full:pr-2 nav-full:pl-5">
          <h2 className="sr-only text-meta font-normal text-muted nav-full:not-sr-only">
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
