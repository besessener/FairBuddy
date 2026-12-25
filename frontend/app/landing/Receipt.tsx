"use client";

import { useState } from "react";

import { fitNumber } from "../components/fit";
import { Avatar } from "../components/Avatar";
import { Stepper } from "../components/Stepper";
import { useT } from "../hooks/translate";
import type { Color } from "../lib/client";
import { PIZZA, pizzaShare } from "./share";
import { receipt } from "./messages";
import { bilingual } from "./words";

const say = bilingual(receipt);

const FRIENDS: [emoji: string, color: Color][] = [
  ["🦊", "marigold"],
  ["🐻", "sky"],
  ["🐸", "rose"],
  ["🐙", "mint"],
  ["🦉", "lilac"],
  ["🐯", "lime"],
  ["🐼", "coral"],
  ["🐧", "sand"],
  ["🦁", "sky"],
  ["🐨", "marigold"],
  ["🐵", "mint"],
  ["🦄", "lilac"],
];

/** The one idea of FairBuddy, with the same split code as the app. */
export function Receipt() {
  const [friends, setFriends] = useState(4);
  const t = useT(receipt);
  const { each, extra } = pizzaShare(friends);

  return (
    <div className="@container border-t-2 border-ink pt-4">
      <div className="flex flex-wrap items-center gap-x-3">
        <span aria-hidden="true" className="text-[1.75rem] leading-none">
          🍕
        </span>
        <div className="min-w-0 flex-[1_1_7rem]">
          <p className="font-medium">{say((t) => t("pizza"))}</p>
          <p className="text-meta text-muted">{say((t) => t("paid"))}</p>
        </div>
        <p className="ml-auto text-head tabular-nums">
          {say((_, money) => money(PIZZA))}
        </p>
      </div>

      <div aria-hidden="true" className="mt-5 flex gap-0.5">
        {FRIENDS.slice(0, friends).map(([emoji, color]) => (
          <Avatar key={emoji} name="" emoji={emoji} color={color} size={28} />
        ))}
      </div>
      <div className="mt-1 -ml-3">
        <Stepper
          label={t("howMany")}
          value={friends}
          min={2}
          max={12}
          onChange={setFriends}
          text={
            <span className="inline-block min-w-[min(7rem,28vw)]">
              {say((t) => t("friends", { count: friends }))}
            </span>
          }
        />
      </div>

      <div aria-live="polite" className="mt-3">
        <p>
          <span
            className="block text-number wrap-anywhere whitespace-normal"
            // As wide as the longest one, so that the size stays.
            style={fitNumber("20,00 €")}
          >
            {say((_, money) => money(each))}
          </span>
          <span className="mt-2 block text-head">{say((t) => t("each"))}</span>
        </p>
        <p className="mt-1 min-h-10 max-w-72 text-meta text-muted">
          {say((t) =>
            extra > 0 ? t("leftOver", { count: extra }) : t("even"),
          )}
        </p>
      </div>
    </div>
  );
}
