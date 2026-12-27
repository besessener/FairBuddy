export type Side = "left" | "right";

/** A finger never holds quite still when it taps. */
const SLOP = 10;
/** This much of the row, but never further than a thumb reaches without letting go. */
const SHARE = 0.35;
const FAR = 160;

export interface Point {
  x: number;
  y: number;
}

/** A finger on a row: which way it goes, and whether letting go does something. Only the distance counts, not how fast. */
export class Swipe {
  /** Undefined until the finger has moved far enough to tell a swipe from scrolling. */
  private isSideways: boolean | undefined;
  /** How far the row has moved: without the slop, or it would jump when it starts. */
  private by = 0;

  constructor(
    private readonly start: Point,
    private readonly width: number,
    /** Where something waits. To the other side the row does not go. */
    private readonly sides: Record<Side, boolean>,
  ) {}

  /** How far the row goes along, or null while it stays where it is. */
  move(point: Point): number | null {
    const x = point.x - this.start.x;
    const y = point.y - this.start.y;
    if (this.isSideways === undefined && Math.hypot(x, y) > SLOP)
      this.isSideways = Math.abs(x) > Math.abs(y);
    if (!this.isSideways) return null;
    this.by = this.sides[x > 0 ? "right" : "left"]
      ? Math.sign(x) * Math.max(0, Math.abs(x) - SLOP)
      : 0;
    return this.by;
  }

  /** What letting go here does: nothing before the row is far enough. */
  get end(): Side | null {
    if (Math.abs(this.by) < Math.min(this.width * SHARE, FAR)) return null;
    return this.by > 0 ? "right" : "left";
  }
}
