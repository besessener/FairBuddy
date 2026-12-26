import { afterEach, expect, it, vi } from "vitest";

import { focusAmount } from "./focusAmount";

afterEach(() => vi.unstubAllGlobals());

it("leads to the amount of the open editor", () => {
  const focus = vi.fn();
  const querySelector = vi.fn(() => ({ focus }));
  vi.stubGlobal("document", { querySelector });
  focusAmount();
  expect(querySelector).toHaveBeenCalledWith("[name=amount]");
  expect(focus).toHaveBeenCalledOnce();
});

it("does nothing while the editor still loads", () => {
  vi.stubGlobal("document", { querySelector: () => null });
  expect(focusAmount).not.toThrow();
});
