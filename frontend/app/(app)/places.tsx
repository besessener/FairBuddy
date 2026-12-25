"use client";

import { usePathname } from "next/navigation";

import type { IconName } from "../components/Icon";
import { Words } from "../components/Words";
import {
  activityUrl,
  friendUrl,
  type GroupUrl,
  groupsUrl,
  groupUrl,
  settingsUrl,
  withoutOverlay,
} from "../lib/urls";
import { messages } from "./messages";

type Word = keyof typeof messages.en;

/** The frame is prerendered, so its words are there in both languages. */
export function Word({ of }: { of: Word }) {
  return <Words en={messages.en[of]} de={messages.de[of]} />;
}

interface Place {
  word: Word;
  icon: IconName;
  href: () => string;
  paths: string[];
}

export const PLACES = {
  groups: {
    word: "home",
    icon: "groups",
    href: groupsUrl,
    paths: ["/groups/", "/group/"],
  },
  activity: {
    word: "activity",
    icon: "activity",
    href: activityUrl,
    paths: ["/activity/"],
  },
  friends: {
    word: "friends",
    icon: "friends",
    href: friendUrl,
    paths: ["/friends/"],
  },
  you: {
    word: "you",
    icon: "you",
    href: settingsUrl,
    paths: ["/settings/"],
  },
} satisfies Record<string, Place>;

export function useCurrent(place: Place): "page" | undefined {
  const path = usePathname();
  return place.paths.includes(path) ? "page" : undefined;
}

export type AddLink = { href: string; overlay?: "push" | "replace" };

export const ADD_ANYWHERE: AddLink = { href: groupsUrl({ newEntry: true }) };

/** A new expense in the open group, else in the last used one. */
export function addTo(url: GroupUrl | null): AddLink {
  if (!url) return ADD_ANYWHERE;
  const covered = url.e || url.new || url.settle;
  return {
    href: groupUrl({ ...withoutOverlay(url), new: true }),
    overlay: covered ? "replace" : "push",
  };
}

/** Narrow: the icon above its name. Wide: both in one row. */
export const ITEM =
  "flex w-full flex-col items-center justify-center gap-0.5 rounded-control px-1 py-2 text-center text-[0.75rem] leading-4 hover:bg-muted nav-full:min-h-9 nav-full:flex-row nav-full:justify-start nav-full:gap-3 nav-full:px-3 nav-full:py-1.5 nav-full:text-left nav-full:text-[0.9375rem] pointer-coarse:min-h-11";
export const CURRENT = "bg-muted font-semibold";
