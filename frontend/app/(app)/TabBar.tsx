"use client";

import { Suspense } from "react";

import { AppLink } from "../components/AppLink";
import { Icon } from "../components/Icon";
import { useGroupUrl } from "../hooks/screen";
import {
  type AddLink,
  ADD_ANYWHERE,
  addTo,
  PLACES,
  useCurrent,
  Word,
} from "./places";

function Tab({ place }: { place: (typeof PLACES)[keyof typeof PLACES] }) {
  const current = useCurrent(place);
  return (
    <AppLink
      href={place.href()}
      aria-current={current}
      className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[min(0.75rem,3.75vw)] leading-4 focus-visible:-outline-offset-2 ${
        current ? "font-semibold" : "text-muted-foreground"
      }`}
    >
      {current && (
        <span
          aria-hidden="true"
          className="absolute top-1 h-0.5 w-6 bg-foreground"
        />
      )}
      <Icon name={place.icon} size={24} />
      <Word of={place.word} />
    </AppLink>
  );
}

function Bar({ add }: { add: AddLink }) {
  return (
    <nav
      aria-label="FairBuddy"
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
    >
      <div className="mx-auto flex h-16 max-w-176 items-stretch px-1">
        <Tab place={PLACES.groups} />
        <Tab place={PLACES.activity} />
        <div className="grid min-w-0 flex-1 place-items-center">
          <AppLink
            {...add}
            className="pressable grid size-[min(3.5rem,18vw)] place-items-center rounded-2xl border-2 border-action-edge bg-accent text-on-accent"
          >
            <Icon name="plus" size={24} />
            <span className="sr-only">
              <Word of="newExpense" />
            </span>
          </AppLink>
        </div>
        <Tab place={PLACES.friends} />
        <Tab place={PLACES.you} />
      </div>
    </nav>
  );
}

/** Not on tasks that fill the screen: adding, editing and settling. */
function BarHere() {
  const url = useGroupUrl();
  if (url && (url.new || url.edit || url.settle)) return null;
  return <Bar add={addTo(url)} />;
}

export function TabBar() {
  return (
    <Suspense fallback={<Bar add={ADD_ANYWHERE} />}>
      <BarHere />
    </Suspense>
  );
}
