interface Size {
  width: number;
  height: number;
}
/** From 0 to 1, from the left and the top of the frame. */
export interface Point {
  x: number;
  y: number;
}
/** The square of a picture that is kept, in pixels of the picture. The frame shows it. */
export interface Crop {
  left: number;
  top: number;
  side: number;
}

export const MAX_ZOOM = 8;
const MIDDLE: Point = { x: 0.5, y: 0.5 };

const between = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

function inside({ left, top, side }: Crop, { width, height }: Size): Crop {
  return {
    left: between(left, 0, width - side),
    top: between(top, 0, height - side),
    side,
  };
}

/** As much as fits, from the middle. */
export function middleOf({ width, height }: Size): Crop {
  const side = Math.min(width, height);
  return { left: (width - side) / 2, top: (height - side) / 2, side };
}

/** 1: as much of the picture as fits. */
export function zoomOf({ side }: Crop, picture: Size): number {
  return middleOf(picture).side / side;
}

/** What is seen at `at` stays there, as far as the picture reaches. */
export function zoomTo(
  crop: Crop,
  picture: Size,
  zoom: number,
  at = MIDDLE,
): Crop {
  const side = middleOf(picture).side / between(zoom, 1, MAX_ZOOM);
  const less = crop.side - side;
  const { left, top } = crop;
  return inside(
    { left: left + less * at.x, top: top + less * at.y, side },
    picture,
  );
}

/** The picture follows a finger that moves by this part of the frame. */
export function moveBy(crop: Crop, picture: Size, { x, y }: Point): Crop {
  const { left, top, side } = crop;
  return inside({ left: left - x * side, top: top - y * side, side }, picture);
}

/** A finger is never quite still. */
const TAP = 0.02;
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const halfway = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** What one finger, or the mouse, or two fingers do to the picture. */
export class Fingers {
  private readonly down = new Map<number, Point>();
  private isTap = false;

  press(id: number, at: Point): void {
    this.isTap = this.down.size === 0;
    this.down.set(id, at);
  }

  /** `by`: how far the picture moves, `factor`: how much larger it gets around `at`. Null: this finger is not down. */
  move(id: number, to: Point) {
    const from = this.down.get(id);
    if (!from) return null;
    const other = [...this.down].find(([key]) => key !== id)?.[1];
    if (distance(from, to) <= TAP) {
      if (this.isTap) return null;
    } else this.isTap = false;
    this.down.set(id, to);
    if (!other) return { by: minus(to, from), factor: 1, at: to };
    const at = halfway(to, other);
    return {
      by: minus(at, halfway(from, other)),
      factor: distance(to, other) / Math.max(distance(from, other), 0.01),
      at,
    };
  }

  /** Whether it was only a tap. */
  release(id: number): boolean {
    return this.down.delete(id) && this.isTap;
  }
}
