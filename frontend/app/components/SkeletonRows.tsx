/** No words, no shimmer, and the height of the rows that will take its place. */
export function SkeletonRows({ rows }: { rows: number }) {
  return (
    <div aria-hidden="true" className="divide-y">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex h-16 items-center gap-3 compact:h-13">
          <span className="bone size-10 flex-none rounded-control" />
          <span className="flex-1 space-y-2">
            <span className="bone block h-3.5 w-2/5" />
            <span className="bone block h-3 w-1/4" />
          </span>
          <span className="bone h-3.5 w-16" />
        </div>
      ))}
    </div>
  );
}
