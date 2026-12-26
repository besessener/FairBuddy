import { expect, test } from "vitest";
import { CATEGORIES, COLORS, defaultColor, LIMITS } from "./limits";

test("the default colour is the sum of the character codes modulo 8", () => {
  expect(
    ["0", "1", "2", "3", "4", "5", "6", "7", "8"].map(defaultColor),
  ).toEqual([...COLORS, "marigold"]);
  expect(defaultColor("01")).toBe("coral");
  expect(COLORS).toEqual([
    "marigold",
    "coral",
    "rose",
    "lilac",
    "sky",
    "mint",
    "lime",
    "sand",
  ]);
});

test("limits and categories are those of the server", () => {
  expect(CATEGORIES.join(" ")).toBe(
    "food groceries transport lodging activities shopping home health gifts other",
  );
  expect(LIMITS).toEqual({
    groupName: 60,
    name: 40,
    title: 80,
    itemName: 80,
    note: 500,
    amount: 100000000000,
    activeMembers: 50,
    items: 60,
    units: 99,
    share: 99,
    entries: 5000,
    importBatch: 50,
    imageBytes: 1048576,
    faceBytes: 65536,
    faceSide: 256,
    faces: 100,
  });
});
