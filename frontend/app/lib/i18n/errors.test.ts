import { expect, it } from "vitest";

import type { ApiErrorCode } from "../client";
import { errorKey, errors } from "./errors";

it.each<[ApiErrorCode, string]>([
  ["owner_only", "Only the owner can do this."],
  ["currency_locked", "The currency is fixed once there are expenses."],
  ["spot_taken", "Someone just took this spot."],
  ["not_found", "You are not in this group, or it no longer exists."],
  ["limit_reached", "The limit is reached. Nothing more fits here."],
  ["busy", "That didn't work. Please try again."],
  ["network", "That didn't work. Please try again."],
])("explains %s", (code, text) => {
  expect(errors.en[errorKey(code)]).toBe(text);
});

it("says why an entry does not fit the group any more", () => {
  const texts = (
    ["entry.create", "entry.restore", "group.update"] as const
  ).map((kind) => errorKey("currency_locked", [], kind));
  expect(texts).toEqual([
    "currencyChanged",
    "currencyChanged",
    "currencyLocked",
  ]);
});

it("says when it is the other person who has no room", () => {
  expect(errorKey("limit_reached", [{ path: "known", code: "groups" }])).toBe(
    "personFull",
  );
});

it("says that the group is full when members reach the limit", () => {
  const field = (code: "members" | "entries") => [{ path: "", code }];

  expect(errorKey("limit_reached", field("members"))).toBe("groupFull");
  expect(errorKey("limit_reached", field("entries"))).toBe("limit");
  expect(errorKey("busy", field("members"))).toBe("failed");
});
