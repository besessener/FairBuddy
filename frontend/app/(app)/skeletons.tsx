import type { ReactNode } from "react";

import { SkeletonRows } from "../components/SkeletonRows";
import { Column } from "./Column";

/** The shapes of a page before it is alive: no words, and the sizes of what comes. */
export function Skeleton({
  phone,
  desk,
}: {
  phone: ReactNode;
  desk: ReactNode;
}) {
  return (
    <>
      <div className="lg:hidden">
        <Column>{phone}</Column>
      </div>
      <div className="hidden min-h-dvh lg:flex">{desk}</div>
    </>
  );
}

export function TitleBone() {
  return (
    <div className="flex h-14 items-center">
      <span className="bone h-7 w-40" />
    </div>
  );
}

export function BalanceBone() {
  return (
    <div className="space-y-3 py-4">
      <span className="bone block h-5 w-28" />
      <span className="bone block h-20 w-full max-w-80" />
    </div>
  );
}

export function RowsBone({ rows }: { rows: number }) {
  return <SkeletonRows rows={rows} />;
}

/** Main column and inspector. */
export function DeskBone({
  main,
  side,
}: {
  main: ReactNode;
  side?: ReactNode;
}) {
  return (
    <>
      <div className="min-w-0 flex-1 px-8 py-5">{main}</div>
      <div className="w-84 flex-none border-l px-5 py-4 min-[112rem]:w-100">
        {side}
      </div>
    </>
  );
}
