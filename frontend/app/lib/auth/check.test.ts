import { describe, expect, it } from "vitest";

import {
  authCodeOf,
  codeDigits,
  isEmail,
  isLongEnough,
  isWholeCode,
} from "./check";
import { AuthError } from "./errors";

describe("isEmail", () => {
  it.each(["ada@example.com", "  ada.b+x@mail.example.co.uk "])(
    "takes %j",
    (text) => expect(isEmail(text)).toBe(true),
  );
  it.each([
    "",
    "ada",
    "ada@example",
    "ada@example.",
    "@example.com",
    "ada example.com",
    "ada@@example.com",
    "a da@example.com",
    "ada@exa mple.com",
  ])("refuses %j", (text) => expect(isEmail(text)).toBe(false));
});

it("asks for twelve characters, spaces included", () => {
  expect(isLongEnough("elevenchars")).toBe(false);
  expect(isLongEnough("twelve chars")).toBe(true);
});

it("finds the digits in what is pasted", () => {
  expect(codeDigits("123 456")).toBe("123456");
  expect(codeDigits("Your code: 123-4567")).toBe("123456");
  expect(codeDigits("none")).toBe("");
});

it("knows when a code is complete", () => {
  expect(isWholeCode("12345")).toBe(false);
  expect(isWholeCode("123456")).toBe(true);
});

it("names the reason, whatever was thrown", () => {
  expect(authCodeOf(new AuthError("codeWrong"))).toBe("codeWrong");
  expect(authCodeOf(new Error("x"))).toBe("unknown");
});
