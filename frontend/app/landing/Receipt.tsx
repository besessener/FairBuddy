"use client";

import { type ReactNode, useState } from "react";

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
  ["🦊", "sky"],
  ["🐻", "coral"],
  ["🐸", "rose"],
  ["🐙", "mint"],
  ["🦉", "lilac"],
  ["🐯", "lime"],
  ["🐼", "sky"],
  ["🐧", "sand"],
  ["🦁", "rose"],
  ["🐨", "coral"],
  ["🐵", "mint"],
  ["🦄", "lilac"],
];

/**
 * The one idea of FairBuddy, with the same split code as the app, in the one place of colour. Like the slab of the app
 * it ends in the next step, which takes taps on the number, too: `children` is that link.
 */
export function Receipt({ children }: { children: ReactNode }) {
  const [friends, setFriends] = useState(4);
  const t = useT(receipt);
  const { each, extra } = pizzaShare(friends);

  return (
    <div className="@container w-full lg:max-w-xl">
      <div className="flex flex-wrap items-center gap-x-3">
        <span aria-hidden="true" className="text-[1.75rem] leading-none">
          🍕
        </span>
        <div className="min-w-0 flex-[1_1_7rem]">
          <p className="font-medium">{say((t) => t("pizza"))}</p>
          <p className="text-meta">{say((t) => t("paid"))}</p>
        </div>
        <p className="ml-auto text-head figures">
          {say((_, money) => money(PIZZA))}
        </p>
      </div>

      <div
        aria-hidden="true"
        className="mt-4 flex gap-0.5 *:min-w-0 *:shrink *:rounded-none *:first:rounded-l *:last:rounded-r lg:mt-8 lg:*:size-11 lg:*:text-[1.625rem]"
      >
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

      <div className="relative mt-3 lg:mt-8">
        <div aria-live="polite">
          <p>
            <span
              className="block text-number wrap-anywhere whitespace-normal"
              // As wide as the longest one, so that the size stays.
              style={fitNumber("20,00 €", 9)}
            >
              {say((_, money) => money(each))}
            </span>
            <span className="mt-2 block text-head">
              {say((t) => t("each"))}
            </span>
          </p>
          <p className="mt-1 min-h-9 max-w-72 text-meta">
            {say((t) =>
              extra > 0 ? t("leftOver", { count: extra }) : t("even"),
            )}
          </p>
        </div>
        {children}
      </div>
    </div>
  );
}
