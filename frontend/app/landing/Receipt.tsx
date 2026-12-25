"use client";

import { useState } from "react";

import { Avatar } from "../components/Avatar";
import { Stepper } from "../components/Stepper";
import { TILES } from "../components/tiles";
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
    <div className="rounded-card bg-card p-5 card-lift short:p-4 lg:p-8">
      <div className="flex flex-wrap items-center gap-x-3">
        <span
          aria-hidden="true"
          className={`grid size-11 flex-none place-items-center rounded-control text-[1.5rem] leading-none ${TILES.coral}`}
        >
          🍕
        </span>
        <div className="min-w-0 flex-[1_1_7rem]">
          <p className="text-row">{say((t) => t("pizza"))}</p>
          <p className="text-small text-muted-foreground">
            {say((t) => t("paid"))}
          </p>
        </div>
        <p className="ml-auto text-title tabular-nums">
          {say((_, money) => money(PIZZA))}
        </p>
      </div>

      <div className="my-4 border-t short:my-3 border-dashed border-control-border" />

      <div className="flex justify-center" aria-hidden="true">
        <span className="flex flex-wrap justify-center -space-x-2">
          {FRIENDS.slice(0, friends).map(([emoji, color]) => (
            <span key={emoji} className="rounded-full border-2 border-card">
              <Avatar name="" emoji={emoji} color={color} size={28} />
            </span>
          ))}
        </span>
      </div>
      <div className="mt-2 flex justify-center">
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

      <div className="my-4 border-t short:my-3 border-dashed border-control-border" />

      <div aria-live="polite" className="text-center">
        <p className="inline-flex flex-wrap items-baseline justify-center gap-x-2 double-rule pb-1">
          <span
            className="text-amount-lg"
            style={{ fontSize: "min(2.75rem, 14vw)" }}
          >
            {say((_, money) => money(each))}
          </span>
          <span className="text-row">{say((t) => t("each"))}</span>
        </p>
        <p className="mx-auto mt-2 grid min-h-10 max-w-72 place-items-center text-small text-muted-foreground">
          {say((t) =>
            extra > 0 ? t("leftOver", { count: extra }) : t("even"),
          )}
        </p>
      </div>
    </div>
  );
}
