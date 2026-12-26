import { expect, test } from "vitest";
import { readVectors } from "../vectors.mjs";
import { CATEGORIES, COLORS, defaultColor, LIMITS } from "./limits";

test("the default colour is the sum of the character codes modulo 8", () => {
  expect(
    ["0", "1", "2", "3", "4", "5", "6", "7", "8"].map(defaultColor),
  ).toEqual([...COLORS, "marigold"]);
  expect(defaultColor("01")).toBe("coral");
});

test("limits, colours and categories are those of the server", () => {
  // `test_values.py` compares those of the server with the same file.
  expect({ limits: LIMITS, colors: COLORS, categories: CATEGORIES }).toEqual(
    readVectors("limits"),
  );
});
