import { expect, it, vi } from "vitest";

import {
  givePicture,
  hasFiles,
  picturesOf,
  takePictures,
  targetOf,
} from "./pictures";

const file = (type: string) => new File(["x"], "x", { type });

it("knows files from dragged text", () => {
  expect(hasFiles({ types: ["Files"] })).toBe(true);
  expect(hasFiles({ types: ["text/plain", "Files"] })).toBe(true);
  expect(hasFiles({ types: ["text/plain"] })).toBe(false);
  expect(hasFiles(null)).toBe(false);
});

it("finds the pictures among the files", () => {
  const [pdf, png, jpeg] = [
    file("application/pdf"),
    file("image/png"),
    file("image/jpeg"),
  ];
  expect(picturesOf({ files: [pdf, png, jpeg] })).toEqual([png, jpeg]);
  expect(picturesOf({ files: [pdf] })).toEqual([]);
  expect(picturesOf({ files: [] })).toBeUndefined();
  expect(picturesOf(null)).toBeUndefined();
});

it("puts it on the row, into the editor or into a new expense", () => {
  const row = { entry: "e1", kind: "expense" };
  expect(targetOf(row, false)).toEqual({ kind: "row", id: "e1" });
  expect(targetOf(row, true)).toEqual({ kind: "row", id: "e1" });
  expect(targetOf({ entry: "p1", kind: "payment" }, false)).toEqual({
    kind: "group",
  });
  expect(targetOf({}, true)).toEqual({ kind: "editor" });
  expect(targetOf(undefined, false)).toEqual({ kind: "group" });
});

it("keeps a picture until an editor is there", () => {
  const [first, second, third] = ["a", "b", "c"].map(() => file("image/png"));
  const [editor, next] = [vi.fn(), vi.fn()];
  givePicture(first!, 2);
  const leave = takePictures(editor);
  expect(editor).toHaveBeenLastCalledWith(first, 2);
  givePicture(second!, 0);
  expect(editor).toHaveBeenLastCalledWith(second, 0);

  // The next editor can be there before the last one has gone.
  const leaveNext = takePictures(next);
  expect(next).not.toHaveBeenCalled();
  leave();
  givePicture(third!, 0);
  expect(next).toHaveBeenCalledExactlyOnceWith(third, 0);
  leaveNext();
  givePicture(first!, 0);
  expect(next).toHaveBeenCalledTimes(1);
  takePictures(editor)();
  expect(editor).toHaveBeenCalledTimes(3);
});
