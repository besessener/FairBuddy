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

/** The same at the end of the content, where the frame does not know it. It stays in view while that scrolls. */
export function StickyFoot({
  page = false,
  children,
  ...foot
}: {
  /** At the edge of the screen, not in a dialog. */
  page?: boolean;
  words?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className={`bleed foot sticky mt-5 ${page ? "bottom-0 bg-ground" : "-bottom-6 -mb-6 bg-raised"}`}
    >
      <Foot {...foot}>{children}</Foot>
    </div>
  );
}
