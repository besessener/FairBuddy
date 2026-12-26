import { describe, expect, it } from "vitest";

import { Fingers, MAX_ZOOM, middleOf, moveBy, zoomOf, zoomTo } from "./crop";

const wide = { width: 1000, height: 400 };
const start = middleOf(wide);

describe("the square that is kept", () => {
  it("is as large as fits, in the middle", () => {
    expect(start).toEqual({ left: 300, top: 0, side: 400 });
    expect(middleOf({ width: 200, height: 500 })).toEqual({
      left: 0,
      top: 150,
      side: 200,
    });
    expect(zoomOf(start, wide)).toBe(1);
  });

  it("moves against the finger, and stops at the edge", () => {
    expect(moveBy(start, wide, { x: 0.25, y: 0 }).left).toBe(200);
    expect(moveBy(start, wide, { x: -0.25, y: 0 }).left).toBe(400);
    expect(moveBy(start, wide, { x: 9, y: 9 })).toEqual({ ...start, left: 0 });
    expect(moveBy(start, wide, { x: -9, y: -9 })).toEqual({
      ...start,
      left: 600,
    });
    const near = zoomTo(start, wide, 2);
    expect(moveBy(near, wide, { x: 0, y: 0.25 }).top).toBe(50);
    expect(moveBy(near, wide, { x: 0, y: -9 }).top).toBe(200);
  });

  it("gets smaller around what stays where it is", () => {
    expect(zoomTo(start, wide, 2)).toEqual({ left: 400, top: 100, side: 200 });
    const corner = zoomTo(start, wide, 4, { x: 1, y: 0 });
    expect(corner).toEqual({ left: 600, top: 0, side: 100 });
    expect(zoomOf(corner, wide)).toBe(4);
    // Back out, the picture still fills the frame.
    const low = moveBy(corner, wide, { x: -9, y: -9 });
    expect(zoomTo(low, wide, 1)).toEqual({ left: 600, top: 0, side: 400 });
  });

  it("is never larger than the picture nor too small", () => {
    expect(zoomTo(start, wide, 0.5)).toEqual(start);
    expect(zoomTo(start, wide, 99).side).toBe(400 / MAX_ZOOM);
  });
});

describe("fingers", () => {
  it("move the picture with one of them", () => {
    const fingers = new Fingers();
    expect(fingers.move(1, { x: 0.5, y: 0.5 })).toBeNull();
    fingers.press(1, { x: 0.5, y: 0.5 });
    expect(fingers.move(1, { x: 0.75, y: 0.25 })).toEqual({
      by: { x: 0.25, y: -0.25 },
      factor: 1,
      at: { x: 0.75, y: 0.25 },
    });
    // From then on every small step counts.
    expect(fingers.move(1, { x: 0.76, y: 0.25 })?.by.x).toBeCloseTo(0.01);
    expect(fingers.release(1)).toBe(false);
    expect(fingers.move(1, { x: 0, y: 0 })).toBeNull();
  });

  it("only tap when they stay nearly still", () => {
    const fingers = new Fingers();
    fingers.press(1, { x: 0.5, y: 0.5 });
    expect(fingers.move(1, { x: 0.51, y: 0.51 })).toBeNull();
    expect(fingers.release(1)).toBe(true);
    expect(fingers.release(1)).toBe(false);
    // A second one makes it more than that.
    fingers.press(1, { x: 0.5, y: 0.5 });
    fingers.press(2, { x: 0.7, y: 0.5 });
    expect(fingers.release(2)).toBe(false);
  });

  it("make it larger and smaller with two of them", () => {
    const fingers = new Fingers();
    fingers.press(1, { x: 0.25, y: 0.5 });
    fingers.press(2, { x: 0.5, y: 0.5 });
    expect(fingers.move(2, { x: 0.75, y: 0.5 })).toEqual({
      by: { x: 0.125, y: 0 },
      factor: 2,
      at: { x: 0.5, y: 0.5 },
    });
    expect(fingers.move(1, { x: 0.5, y: 0.5 })?.factor).toBe(0.5);
    // Two that meet do not make it endless.
    fingers.move(1, { x: 0.75, y: 0.5 });
    expect(fingers.move(1, { x: 0.65, y: 0.5 })?.factor).toBeCloseTo(10);
    expect(fingers.release(2)).toBe(false);
    expect(fingers.move(1, { x: 0.5, y: 0.5 })?.factor).toBe(1);
    expect(fingers.release(1)).toBe(false);
  });
});
