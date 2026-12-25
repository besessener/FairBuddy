import type { ReactNode } from "react";

/** What stands at the foot of a dialog: the other ways as words, then the slab. */
export function Foot({
  words,
  children,
}: {
  words?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <>
      {words && (
        <div
          className={`flex min-h-14 flex-wrap items-center justify-between gap-x-6 border-t px-(--m) ${children ? "" : "pb-[env(safe-area-inset-bottom)]"}`}
        >
          {words}
        </div>
      )}
      {children}
    </>
  );
}
