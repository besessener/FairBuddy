import { afterEach, expect, it, vi } from "vitest";

import {
  type FaceSource,
  faceUrl,
  loadMissingFaces,
  subscribeFaces,
  takeFacesFrom,
  wantFace,
} from "./faces";

/** Has only what is in `there`. */
function sourceWith(...there: string[]) {
  const urls = new Map<string, string>();
  const source = {
    there: new Set(there),
    url: (id: string) => urls.get(id) ?? null,
    load: vi.fn<FaceSource["load"]>(async (ids, onFound) => {
      for (const id of ids.filter((id) => source.there.has(id))) {
        urls.set(id, `blob:${id}`);
        onFound();
      }
    }),
  };
  return source;
}
const asked = (source: ReturnType<typeof sourceWith>) =>
  source.load.mock.calls.map(([ids]) => ids);
const settled = () => new Promise((resolve) => setTimeout(resolve));
const stops: (() => void)[] = [];
const want = (id: string) => stops.push(wantFace(id));

afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  takeFacesFrom(null);
});

it("asks once for all that appear together, and tells when they are there", async () => {
  const source = sourceWith("a", "b");
  takeFacesFrom(source);
  const listener = vi.fn();
  const stop = subscribeFaces(listener);
  ["a", "b", "a"].forEach(want);
  expect(faceUrl("a")).toBeNull();
  await settled();
  expect(asked(source)).toEqual([["a", "b"]]);
  expect(faceUrl("a")).toBe("blob:a");
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
  want("a");
  await settled();
  expect(asked(source)).toHaveLength(1);
  takeFacesFrom(null);
  expect(listener).toHaveBeenCalledTimes(2);
});

it("asks again for what is missing, but only while it is on the page", async () => {
  const source = sourceWith("a");
  takeFacesFrom(source);
  ["a", "b", "c", "c"].forEach(want);
  await settled();
  stops[1]!();
  stops[2]!();
  source.there.add("c");
  loadMissingFaces();
  await settled();
  expect(asked(source)).toEqual([["a", "b", "c"], ["c"]]);
  expect(faceUrl("c")).toBe("blob:c");
  stops.splice(1, 2);
});

it("does not ask twice at the same time", async () => {
  const source = sourceWith();
  takeFacesFrom(source);
  want("a");
  await settled();
  loadMissingFaces();
  loadMissingFaces();
  await settled();
  expect(asked(source)).toEqual([["a"], ["a"]]);
});

it("tries again after a failure", async () => {
  const source = sourceWith("a");
  source.load.mockRejectedValueOnce(new Error("offline"));
  takeFacesFrom(source);
  want("a");
  await settled();
  expect(faceUrl("a")).toBeNull();
  loadMissingFaces();
  await settled();
  expect(faceUrl("a")).toBe("blob:a");
});

it("waits for the data, and forgets everything with it", async () => {
  want("a");
  await settled();
  const first = sourceWith("a");
  takeFacesFrom(first);
  await settled();
  expect(faceUrl("a")).toBe("blob:a");
  const listener = vi.fn();
  const stop = subscribeFaces(listener);
  takeFacesFrom(null);
  expect(faceUrl("a")).toBeNull();
  expect(listener).toHaveBeenCalledTimes(1);
  stop();
});

it("does not wait for the answer of a source that is gone", async () => {
  const slow = sourceWith();
  slow.load.mockReturnValue(new Promise(() => undefined));
  takeFacesFrom(slow);
  want("a");
  await settled();
  const next = sourceWith("a");
  takeFacesFrom(next);
  await settled();
  expect(faceUrl("a")).toBe("blob:a");
});
