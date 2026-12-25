import { expect, it, vi } from "vitest";

import {
  givePicture,
  hasFiles,
  pictureOf,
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

it("finds the first picture", () => {
  const [pdf, png, jpeg] = [
    file("application/pdf"),
    file("image/png"),
    file("image/jpeg"),
  ];
  expect(pictureOf({ files: [pdf, png, jpeg] })).toBe(png);
  expect(pictureOf({ files: [pdf] })).toBeNull();
  expect(pictureOf({ files: [] })).toBeUndefined();
  expect(pictureOf(null)).toBeUndefined();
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
  givePicture(first!);
  const leave = takePictures(editor);
  expect(editor).toHaveBeenLastCalledWith(first);
  givePicture(second!);
  expect(editor).toHaveBeenLastCalledWith(second);

  // The next editor can be there before the last one has gone.
  const leaveNext = takePictures(next);
  expect(next).not.toHaveBeenCalled();
  leave();
  givePicture(third!);
  expect(next).toHaveBeenCalledExactlyOnceWith(third);
  leaveNext();
  givePicture(first!);
  expect(next).toHaveBeenCalledTimes(1);
  takePictures(editor)();
  expect(editor).toHaveBeenCalledTimes(3);
});
