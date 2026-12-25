"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";

import { Payment } from "./Payment";
import { Profile } from "./Profile";

const More = dynamic(() => import("./More").then((module) => module.More), {
  ssr: false,
  // Keeps the length of the page, so that scrolling does not stop early.
  loading: () => <div aria-hidden="true" className="h-[80rem]" />,
});

/** All cards in the order of `SECTIONS`. The page around them brings the title. */
export const SettingsSections: () => ReactNode = () => (
  <div className="space-y-10 pt-2 pb-6">
    <Profile />
    <Payment />
    <More />
  </div>
);
