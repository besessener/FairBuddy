import { expect, it, vi } from "vitest";

import { can, provide, run } from "./commands";

it("asks the last one who can", () => {
  const [page, editor] = [vi.fn(), vi.fn()];
  const leavePage = provide(() => ({ close: page, new: page }));
  const leaveEditor = provide(() => ({ close: editor, new: undefined }));

  expect(run("close")).toBe(true);
  expect(editor).toHaveBeenCalledTimes(1);
  expect(page).not.toHaveBeenCalled();

  expect(run("new")).toBe(true);
  expect(page).toHaveBeenCalledTimes(1);
  expect(run("search")).toBe(false);

  leaveEditor();
  run("close");
  expect(page).toHaveBeenCalledTimes(2);
  leavePage();
  expect(run("close")).toBe(false);
});

it("uses what is possible at that moment", () => {
  let isReady = false;
  const handler = vi.fn();
  const leave = provide(() => ({ settle: isReady ? handler : undefined }));
  expect(can("settle")).toBe(false);
  expect(run("settle")).toBe(false);
  isReady = true;
  expect(can("settle")).toBe(true);
  expect(handler).not.toHaveBeenCalled();
  expect(run("settle")).toBe(true);
  leave();
});

it("lets the page overrule what always works", () => {
  const [page, always] = [vi.fn(), vi.fn()];
  const leavePage = provide(() => ({ new: page }));
  const leaveBase = provide(() => ({ new: always, home: always }), true);
  run("new");
  expect(page).toHaveBeenCalledTimes(1);
  expect(always).not.toHaveBeenCalled();
  leavePage();
  run("new");
  expect(always).toHaveBeenCalledTimes(1);
  leaveBase();
});
