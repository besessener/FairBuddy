/** How far a long piece of work is. */
export function ProgressLine({
  label,
  done,
  all,
}: {
  label: string;
  done: number;
  all: number;
}) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={all}
      aria-valuenow={done}
      className="h-3 overflow-hidden rounded-full border border-control-border bg-muted"
    >
      <div
        // Scaled and not widened, so that it moves without a new layout.
        style={{
          transform: `scaleX(${done / Math.max(all, 1)})`,
          transition: "transform 0.15s",
        }}
        className="bar h-full origin-left bg-foreground"
      />
    </div>
  );
}
