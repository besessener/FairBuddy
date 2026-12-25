"use client";

import { usePathname } from "next/navigation";

import { AppLink } from "../components/AppLink";
import { Brand, Header } from "../components/Header";
import { groupsUrl, settingsUrl } from "../lib/urls";
import { Me } from "./Me";
import { Word } from "./places";

/** Inside a group its own bar takes this place. */
export function PhoneHeader() {
  if (usePathname() === "/group/") {
    return <div className="h-[env(safe-area-inset-top)] flex-none md:hidden" />;
  }
  return (
    <Header className="md:hidden">
      <AppLink
        href={groupsUrl()}
        className="inline-flex min-h-11 items-center rounded-control"
      >
        <Brand />
      </AppLink>
      <AppLink
        href={settingsUrl()}
        className="-mr-1.5 grid size-11 place-items-center rounded-full"
      >
        <Me size={28} />
        <span className="sr-only">
          <Word of="settings" />
        </span>
      </AppLink>
    </Header>
  );
}
