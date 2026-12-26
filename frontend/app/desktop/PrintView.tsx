"use client";

import { type ComponentType, useEffect, useState } from "react";
import { flushSync } from "react-dom";

import type { Entry, Group } from "../lib/client";
import type { GroupUrl } from "../lib/urls";
import type { PrintSheet } from "./PrintSheet";

type Props = Parameters<typeof PrintSheet>[0];

/** On paper, the list becomes a statement with all rows. */
export function PrintView(props: {
  group: Group;
  entries: Entry[];
  complete: boolean;
  url: GroupUrl;
}) {
  const [Sheet, setSheet] = useState<ComponentType<Props> | null>(null);
  const [isPrinting, setPrinting] = useState(false);
  const { view } = props.url;
  const isLedger = !view || view === "expenses" || view === "balances";

  useEffect(() => {
    // The browser does not wait for a download between Ctrl+P and the paper.
    const timer = setTimeout(
      () =>
        void import("./PrintSheet").then(
          (module) => setSheet(() => module.PrintSheet),
          // Without a connection the page is printed as it looks.
          () => undefined,
        ),
      1500,
    );
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    addEventListener("beforeprint", before);
    addEventListener("afterprint", after);
    return () => {
      clearTimeout(timer);
      removeEventListener("beforeprint", before);
      removeEventListener("afterprint", after);
    };
  }, []);

  if (!isPrinting || !isLedger || !Sheet) return null;
  return <Sheet {...props} />;
}
