/**
 * ÷ on a small square of ink, for "all settled". It is not the logo: that is the money bag.
 * `settle` lets its two dots come to rest once.
 */
export function Divide({ settle = false }: { settle?: boolean }) {
  const dot = (y: number, from: string) => (
    <rect
      x="13.25"
      y={y}
      width="5.5"
      height="5.5"
      className={settle ? "settle-dot" : undefined}
      style={{ "--settle-from": from } as React.CSSProperties}
    />
  );
  return (
    <svg viewBox="0 0 32 32" className={"size-6 flex-none"} aria-hidden="true">
      <rect width="32" height="32" rx="4" className="fill-ink" />
      <g className="fill-ground">
        {dot(5.75, "-5px")}
        <rect x="6.5" y="13.75" width="19" height="4.5" />
        {dot(20.75, "5px")}
      </g>
    </svg>
  );
}
