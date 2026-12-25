"use client";

import { common } from "../lib/i18n/messages";
import { showToast } from "../lib/toast";
import { useSync } from "./data";
import { useT } from "./i18n";

/** For what cannot wait in the queue. `guard` runs it, or says that it needs a connection. */
export function useOnlineOnly(): {
  online: boolean;
  /** For `aria-disabled`, which only ever says "true". */
  blocked: true | undefined;
  guard: (run: () => void) => void;
} {
  const { online } = useSync();
  const t = useT(common);
  return {
    online,
    blocked: online ? undefined : true,
    guard(run) {
      if (online) run();
      else showToast({ text: t("needsConnection") });
    },
  };
}
