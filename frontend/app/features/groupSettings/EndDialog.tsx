"use client";

import dynamic from "next/dynamic";

/** Asks before somebody leaves a group or deletes it. Loaded when it opens. */
export const EndDialog = dynamic(
  () => import("./EndDialogs").then((module) => module.EndDialogs),
  { ssr: false },
);
