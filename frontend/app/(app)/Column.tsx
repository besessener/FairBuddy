import type { ReactNode } from "react";

/** The one column of phones and tablets, with room for the tab bar below. */
export function Column({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-176 px-(--m) pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-12">
      {children}
    </div>
  );
}
