"use client";

import { type ReactNode, Suspense } from "react";

import { AppLink } from "../components/AppLink";
import { Icon } from "../components/Icon";
import { isTask, useGroupUrl } from "../hooks/screen";
import { News } from "./News";
import {
  type AddLink,
  ADD_ANYWHERE,
  addTo,
  PLACES,
  useCurrent,
  Word,
} from "./places";

function Tab({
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
      className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[min(0.75rem,3.75vw)] leading-none focus-visible:-outline-offset-3 ${
        current ? "font-bold" : "text-muted"
      }`}
    >
      {current && (
        <span
          aria-hidden="true"
          className="absolute inset-x-2.5 -top-px h-[3px] bg-ink"
        />
      )}
      <Icon name={place.icon} />
      <Word of={place.word} />
      {children}
    </AppLink>
  );
}

function Bar({ add }: { add: AddLink }) {
  return (
    <nav
      aria-label="FairBuddy"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-ground md:hidden print:hidden"
    >
      <div className="flex h-16 min-w-0 flex-1 items-stretch mb-[env(safe-area-inset-bottom)]">
        <Tab place={PLACES.groups} />
        <Tab place={PLACES.activity}>
          <News className="absolute top-2 left-1/2 ml-1" />
        </Tab>
        <Tab place={PLACES.friends} />
        <Tab place={PLACES.you} />
      </div>
      {/* Covers the line of the bar, and reaches down to the edge of the screen. */}
      <AppLink
        {...add}
        className="plus -mt-px w-[min(4.5rem,20vw)] pb-[env(safe-area-inset-bottom)]"
      >
        <Icon name="plus" size={28} />
        <span className="sr-only">
          <Word of="newExpense" />
        </span>
      </AppLink>
    </nav>
  );
}

/** Not on tasks that fill the screen: adding, editing and settling. */
function BarHere() {
  const url = useGroupUrl();
  if (isTask(url)) return null;
  return <Bar add={addTo(url)} />;
}

export function TabBar() {
  return (
    <Suspense fallback={<Bar add={ADD_ANYWHERE} />}>
      <BarHere />
    </Suspense>
  );
}
