import type { ReactNode } from "react";

/**
 * The one column of phones and tablets, with room for the tab bar below. A task, such as a new expense, has a foot of
 * its own instead: it fills what is left of the screen, and only what does not fit there scrolls.
 */
export function Column({
  isTask = false,
  children,
}: {
  isTask?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`mx-auto w-full max-w-176 px-(--m) ${isTask ? "flex flex-1 flex-col" : "pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-12"}`}
    >
      {children}
    </div>
  );
}
