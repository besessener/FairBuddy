import { expect, it } from "vitest";

import { ApiError } from "../../../lib/data/retry";
import { leftOut } from "./groups";

const GROUPS = Array.from({ length: 12 }, (_, index) => ({
  name: `Group ${index}`,
}));

it("names the groups with too many people", () => {
  const fields = [
    { path: "groups.1", code: "members" as const },
    { path: "groups.11", code: "members" as const },
  ];
  const error = new ApiError(409, "limit_reached", { fields });
  expect(leftOut(error, GROUPS)).toEqual(["Group 1", "Group 11"]);
});

it("names nothing for other limits", () => {
  const fields = [
    { path: "members", code: "members" as const },
    { path: "groups.1", code: "required" as const },
    { path: "groups.99", code: "members" as const },
  ];
  const error = new ApiError(409, "limit_reached", { fields });
  expect(leftOut(error, GROUPS)).toEqual([]);
});
