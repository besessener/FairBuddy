import { expect, it } from "vitest";

import { afterConfirm, afterForgot, modeOf, signUpStep } from "./steps";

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

it("lets somebody with an invite sign up without asking first", () => {
  expect(signUpStep("code", null)).toBe("signup");
  expect(signUpStep("code", { limit: 100, isFull: true })).toBe("signup");
});

it.each([
  [null, null],
  [{ limit: null, isFull: false }, "signup"],
  [{ limit: 100, isFull: false }, "ask"],
  [{ limit: 100, isFull: true }, "full"],
])("leads everybody else by what is allowed: %j", (access, step) => {
  expect(signUpStep(undefined, access)).toBe(step);
});
