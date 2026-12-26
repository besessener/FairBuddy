import { expect, it, vi } from "vitest";

import { getHost, pushHost, subscribeHost } from "./host";

it("is the topmost open dialog", () => {
  const [lower, upper] = [{}, {}] as HTMLElement[];
  const listener = vi.fn();
  const stop = subscribeHost(listener);
  expect(getHost()).toBeNull();

  const closeLower = pushHost(lower!);
  const closeUpper = pushHost(upper!);
  expect(getHost()).toBe(upper);

  closeLower();
  expect(getHost()).toBe(upper);
  closeUpper();
  expect(getHost()).toBeNull();
  expect(listener).toHaveBeenCalledTimes(4);

  stop();
  pushHost(lower!)();
  expect(listener).toHaveBeenCalledTimes(4);
});
