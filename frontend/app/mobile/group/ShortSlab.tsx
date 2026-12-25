"use client";

import type { MouseEvent } from "react";

import { AppLink } from "../../components/AppLink";
import { useStep } from "../../components/GroupBalance";
import { Money } from "../../components/Money";
import { balanceOf } from "../../lib/balances";
import type { Group } from "../../lib/client";

/** The slab in one line: seen, not read, for the slab itself is still in the page. */
export function ShortSlab({
  group,
  onSeveral,
}: {
  group: Group;
  onSeveral: () => void;
}) {
  const { step } = useStep(group, undefined, onSeveral);
  const { text, href, overlay, onClick } = step;
  const props = {
    tabIndex: -1,
    // Never takes the focus, being hidden from screen readers.
    onMouseDown: (event: MouseEvent) => event.preventDefault(),
    className: "flex h-14 w-full items-center pl-1 text-left text-on",
    children: (
      <span className="min-w-0 pt-1.5 *:block">
        <Money
          amount={Math.abs(balanceOf(group, group.me))}
          currency={group.currency}
          // Large text on a phone leaves little room next to the buttons.
          className="text-go max-[16rem]:text-meta max-[16rem]:font-bold"
        />
        <span className="truncate pb-1.5 text-meta font-medium underline decoration-2 underline-offset-4">
          {text}
        </span>
      </span>
    ),
  };
  return (
    <span aria-hidden="true">
      {href ? (
        <AppLink href={href} overlay={overlay} {...props} />
      ) : (
        <button type="button" onClick={onClick} {...props} />
      )}
    </span>
  );
}
