import { expect, it } from "vitest";

import { checkText, foldName } from "./text";

it("takes names that differ only in case or outer spaces as the same", () => {
  expect(foldName(" Zoë B ")).toBe("zoë b");
  expect(foldName("Zoe")).not.toBe(foldName("Zoë"));
});

it("takes names that look the same as the same", () => {
  for (const twin of ["Ben\u200b", "\u2060B\u00aden", "Ｂｅｎ", "Ben\u2800"]) {
    expect(foldName(twin), JSON.stringify(twin)).toBe("ben");
  }
  expect(foldName("Zoe\u0308")).toBe(foldName("Zoë"));
  expect(foldName("Ben 2")).not.toBe(foldName("Ben"));
});

it("wants a name that can be seen", () => {
  for (const name of ["\u200b", "\u2800", "\u3164\u115f", "\u0301", "\ufe0f"]) {
    expect(checkText("name", name)).toEqual({ error: "required" });
    expect(checkText("groupName", name)).toEqual({ error: "required" });
  }
  // The joiner inside an emoji belongs to it.
  for (const name of ["👩‍🚀", "7", "?", "李"]) {
    expect(checkText("name", name)).toEqual({ value: name });
  }
  expect(checkText("title", "\u200b")).toEqual({ value: "\u200b" });
});
