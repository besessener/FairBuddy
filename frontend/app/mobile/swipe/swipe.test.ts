import { expect, it } from "vitest";

import { Swipe } from "./swipe";

/** Moves through these places, seen from where the finger came down. */
function swipe(
  places: [x: number, y?: number][],
  width = 400,
  sides = { right: true, left: true },
) {
  const path = new Swipe({ x: 200, y: 50 }, width, sides);
  const by = places.map(([x, y = 0]) => path.move({ x: 200 + x, y: 50 + y }));
  return { by, end: path.end };
}

it("stays put for a tap that trembles", () => {
  expect(swipe([[6, 8]])).toEqual({ by: [null], end: null });
});

it("follows the finger, without a jump at the start", () => {
  expect(swipe([[10], [11], [40], [5], [-40]]).by).toEqual([
    null,
    1,
    30,
    0,
    -30,
  ]);
});

it("leaves scrolling alone, also when the finger turns sideways later", () => {
  const nothing = { by: [null, null], end: null };
  expect(
    swipe([
      [4, 12],
      [200, 12],
    ]),
  ).toEqual(nothing);
  expect(
    swipe([
      [12, 12],
      [200, 12],
    ]),
  ).toEqual(nothing);
});

it("goes on when the finger drifts down later", () => {
  expect(
    swipe([
      [12, 4],
      [160, 170],
    ]),
  ).toEqual({ by: [2, 150], end: "right" });
});

it("counts from about a third of the row", () => {
  expect(swipe([[149]]).end).toBeNull();
  expect(swipe([[150]]).end).toBe("right");
  expect(swipe([[-149]]).end).toBeNull();
  expect(swipe([[-150]]).end).toBe("left");
});

it("asks for no more than a thumb can do on a wide screen", () => {
  expect(swipe([[169]], 900).end).toBeNull();
  expect(swipe([[170]], 900).end).toBe("right");
});

it("does nothing when the row comes back before letting go", () => {
  expect(swipe([[200], [100]]).end).toBeNull();
  expect(swipe([[-200], [0]]).end).toBeNull();
});

it("does not go where nothing waits", () => {
  const toLeft = { right: false, left: true };
  expect(swipe([[200]], 400, toLeft)).toEqual({ by: [0], end: null });
  expect(swipe([[200], [-200]], 400, toLeft)).toEqual({
    by: [0, -190],
    end: "left",
  });
});
