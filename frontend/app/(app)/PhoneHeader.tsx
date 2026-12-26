"use client";

import { usePathname } from "next/navigation";

import { AppLink } from "../components/AppLink";
import { Brand, Header } from "../components/Header";
import { groupsUrl } from "../lib/urls";

/** Inside a group its own bar takes this place. */
export function PhoneHeader() {
  if (usePathname() === "/group/") {
    return <div className="h-[env(safe-area-inset-top)] flex-none md:hidden" />;
  }
  return (
    <Header className="md:hidden">
      <AppLink href={groupsUrl()} className="inline-flex min-h-11 items-center">
        <Brand />
      </AppLink>
    </Header>
  );
}
