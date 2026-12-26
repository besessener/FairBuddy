import { expect, it } from "vitest";

import { afterConfirm, afterForgot, modeOf } from "./steps";

it.each([
  ["", "signin"],
  ["mode=signin", "signin"],
  ["mode=signup", "signup"],
  ["mode=forgot", "forgot"],
  ["mode=confirm", "signin"],
])("reads the mode of ?%s", (query, mode) => {
  expect(modeOf(new URLSearchParams(query))).toBe(mode);
});

it("says the same whether there is an account or not", () => {
  expect(afterForgot("reset")).toEqual({ step: "reset", note: "maybeSent" });
  expect(afterForgot("confirm")).toEqual({
    step: "confirm",
    note: "maybeSent",
  });
});

it("goes on to the new password, or back to the known one", () => {
  expect(afterConfirm("forgot")).toEqual({ step: "reset", note: "secondCode" });
  expect(afterConfirm("signup")).toEqual({ step: "signin", note: "confirmed" });
  expect(afterConfirm("signin").step).toBe("signin");
});
