"use client";

import {
  type ComponentType,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useState,
} from "react";

import { useT } from "../hooks/i18n";
import { common } from "../lib/i18n/messages";
import { showToast } from "../lib/toast";

/**
 * Like `dynamic`, for parts that must not take the page along when their code cannot be loaded. A dialog, which is
 * anything with `onClose`, then says that it needs a connection. Everything else stays away until there is one.
 */
export function onDemand<P extends object>(
  load: () => Promise<ComponentType<P>>,
  placeholder?: (props: P) => ReactNode,
): ComponentType<P> {
  const code: { Part?: ComponentType<P> } = {};
  return function OnDemand(props: P) {
    const c = useT(common);
    const [Part, setPart] = useState(() => code.Part);
    const onFail = useEffectEvent(() => {
      if (!("onClose" in props)) return;
      showToast({ text: c("needsConnection") });
      (props.onClose as () => void)();
    });
    useEffect(() => {
      if (Part) return;
      let isGone = false;
      const start = async () => {
        try {
          code.Part = await load();
          if (!isGone) setPart(() => code.Part);
        } catch {
          if (!isGone) onFail();
        }
      };
      const retry = () => void start();
      retry();
      addEventListener("online", retry);
      return () => {
        isGone = true;
        removeEventListener("online", retry);
      };
    }, [Part]);
    return Part ? <Part {...props} /> : placeholder?.(props);
  };
}
