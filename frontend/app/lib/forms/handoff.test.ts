import { expect, it, vi } from "vitest";

import { clearHandover, handedOver, handOver } from "./handoff";
import { getSaved, markSaved, subscribeSaved } from "./saved";

it("hands a draft over to one editor only", () => {
  expect(handedOver("a")).toBeUndefined();
  handOver("a", { title: "Taxi" });
  expect(handedOver("b")).toBeUndefined();
  expect(handedOver("a")).toEqual({ title: "Taxi" });
  clearHandover();
  expect(handedOver("a")).toBeUndefined();
});

it("remembers what was saved last", () => {
  const listener = vi.fn();
  const stop = subscribeSaved(listener);
  expect(getSaved()).toBeNull();
  markSaved("e");
  expect(getSaved()).toBe("e");
  expect(listener).toHaveBeenCalledTimes(1);
  stop();
  markSaved(null);
  expect(getSaved()).toBeNull();
  expect(listener).toHaveBeenCalledTimes(1);
});
