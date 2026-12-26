/** No words, no shimmer, and the height of the rows that will take its place. */
export function SkeletonRows({
  rows,
  dense = false,
}: {
  rows: number;
  /** Rows of a table, one line each. */
  dense?: boolean;
}) {
  return (
    <div aria-hidden="true" className="divide-y">
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className={`flex items-center gap-3 ${dense ? "h-10" : "h-16 compact:h-13"}`}
        >
          <span
            className={`bone flex-none ${dense ? "mr-2 h-4 w-11" : "size-9"}`}
          />
          <span className="flex-1 stack-2">
            <span className="bone block h-3.5 w-2/5" />
            {!dense && <span className="bone block h-3 w-1/4" />}
          </span>
          <span className="bone h-3.5 w-16" />
        </div>
      ))}
    </div>
  );
}

/** In the place of the slab, or of the big number. */
export function SlabBone({ height }: { height: string }) {
  return <div className={`bleed bg-wash ${height}`} />;
}

/** The start page of a phone before it is alive, and while its groups load. */
export function HomeBones() {
  return (
    <div aria-hidden="true">
      <SlabBone height="h-42" />
      <span className="bone mt-9 mb-3 block h-6 w-32" />
      <SkeletonRows rows={4} />
    </div>
  );
}

/** The editor on a phone, before it is there. */
export function EditorBones() {
  return (
    <div aria-hidden="true" className="pt-15">
      <span className="bone block h-[max(2.5rem,14svh)] w-3/5" />
      <span className="mt-10 block h-12 border-b-2 border-ink" />
      <div className="fixed inset-x-0 bottom-0 h-[calc(3.5rem+env(safe-area-inset-bottom))] bg-wash md:left-18" />
    </div>
  );
}

/** A group on a phone, below the bar with the way back. */
export function GroupBones() {
  return (
    <div aria-hidden="true" className="pt-14">
      <span className="bone my-1.5 block h-8 w-56" />
      <span className="bone my-3 mb-5 block h-7 w-32" />
      <SlabBone height="h-34" />
      <span className="bone my-6 block h-6 w-44" />
      <SkeletonRows rows={5} />
    </div>
  );
}
