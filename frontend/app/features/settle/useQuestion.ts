"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { announce } from "../../lib/announce";
import type { Entry, GroupId, Minor, PaymentMethod } from "../../lib/client";
import { keepSent, readSent } from "./sent";
import type { Pair } from "./settle";

export type Payment = { amount: Minor; method: PaymentMethod };
/** What stands in place of the buttons: did the money leave, or is this payment there already? */
export type Question = Payment &
  ({ about: "sent" } | { about: "again"; found: Entry });

/** Asks whoever comes back from the bank or from PayPal, also after the page was loaded again. */
export function useQuestion(
  group: GroupId,
  pair: Pair,
  /** For whoever does not see that it has appeared. */
  textOf: (amount: Minor) => string,
) {
  const [question, setQuestion] = useState<Question | null>(() => {
    const sent = readSent(group, pair);
    return sent && { ...sent, about: "sent" };
  });
  const back = useEffectEvent(() => {
    const sent = readSent(group, pair);
    if (document.hidden || !sent || question) return;
    setQuestion({ ...sent, about: "sent" });
    announce(textOf(sent.amount));
  });
  useEffect(() => {
    const listener = () => back();
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  }, []);
  return {
    question,
    ask: setQuestion,
    dismiss: () => {
      keepSent(null);
      setQuestion(null);
    },
  };
}
