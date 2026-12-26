import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  download,
  fileName,
  hasShareSheet,
  shareOrCopy,
  sharePicture,
} from "./share";

const writeText = vi.fn();
const link = { href: "", download: "", click: vi.fn() };
const named = (name: string) => Object.assign(new Error(name), { name });
const device = (more: object = {}) =>
  vi.stubGlobal("navigator", { clipboard: { writeText }, ...more });

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.stubGlobal("document", { createElement: () => link });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:1");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
  Object.assign(link, { href: "", download: "" });
  device();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("shareOrCopy", () => {
  const shared = { text: "Join us", url: "https://example.com/" };

  it("opens the share sheet where there is one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    device({ share });
    expect(hasShareSheet()).toBe(true);
    expect(await shareOrCopy(shared)).toBe("shared");
    expect(share).toHaveBeenCalledWith(shared);
    expect(writeText).not.toHaveBeenCalled();
  });
  it("does nothing more when the sheet is closed", async () => {
    device({ share: vi.fn().mockRejectedValue(named("AbortError")) });
    expect(await shareOrCopy(shared)).toBe("stopped");
    expect(writeText).not.toHaveBeenCalled();
  });
  it("copies without a sheet, or when the sheet is refused", async () => {
    expect(hasShareSheet()).toBe(false);
    expect(await shareOrCopy(shared)).toBe("copied");
    expect(writeText).toHaveBeenLastCalledWith("Join us\nhttps://example.com/");
    device({ share: vi.fn().mockRejectedValue(named("NotAllowedError")) });
    expect(await shareOrCopy({ text: "Hi" })).toBe("copied");
    expect(writeText).toHaveBeenLastCalledWith("Hi");
  });
  it("says when copying is not allowed either", async () => {
    writeText.mockRejectedValue(new Error("no"));
    expect(await shareOrCopy(shared)).toBe("failed");
  });
});

it.each([
  ["Weekend in Lisbon", "Weekend in Lisbon.csv"],
  ['a/b\\c:d*e?f"g<h>i|j\u0007k', "a b c d e f g h i j k.csv"],
  ["  ..WG  Süd. ", "WG Süd.csv"],
  ["v1.2 plan", "v1.2 plan.csv"],
  ["???", "FairBuddy.csv"],
])("names a file after %s", (name, file) => {
  expect(fileName(name, "csv")).toBe(file);
});

it("saves a file and frees its address later", () => {
  const blob = new Blob(["x"]);
  download(blob, "x.csv");
  expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
  expect(link).toMatchObject({ href: "blob:1", download: "x.csv" });
  expect(link.click).toHaveBeenCalledOnce();
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  vi.advanceTimersByTime(10_000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:1");
});

describe("sharePicture", () => {
  const picture = new Blob(["x"], { type: "image/png" });

  it("hands it to another app", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const canShare = vi.fn().mockReturnValue(true);
    device({ share, canShare });
    await sharePicture(picture, "code.png");
    const { files } = share.mock.calls[0]![0] as { files: File[] };
    expect(files.map(({ name, type }) => [name, type])).toEqual([
      ["code.png", "image/png"],
    ]);
    expect(canShare).toHaveBeenCalledWith({ files });
    expect(link.click).not.toHaveBeenCalled();
  });
  it("does nothing more when that is stopped", async () => {
    const share = vi.fn().mockRejectedValue(named("AbortError"));
    device({ share, canShare: () => true });
    await sharePicture(picture, "code.png");
    expect(link.click).not.toHaveBeenCalled();
  });
  it.each<[string, Partial<Navigator>]>([
    ["without a share sheet", { canShare: () => true }],
    ["where files cannot be shared", { share: vi.fn(), canShare: () => false }],
    ["in an old browser", { share: vi.fn() }],
    [
      "when sharing fails",
      { share: () => Promise.reject(new Error("no")), canShare: () => true },
    ],
  ])("downloads it %s", async (_, features) => {
    device(features);
    await sharePicture(picture, "code.png");
    expect(link.download).toBe("code.png");
    expect(link.click).toHaveBeenCalledOnce();
  });
});
