import { afterEach, expect, it, vi } from "vitest";

import { haptic, hasHaptics } from "./haptics";
import { getPrefs } from "./prefs";

vi.mock("./prefs", () => ({ getPrefs: vi.fn(() => ({ haptics: true })) }));

afterEach(() => vi.unstubAllGlobals());

it("vibrates by kind", () => {
  const vibrate = vi.fn();
  vi.stubGlobal("navigator", { vibrate });
  expect(hasHaptics()).toBe(true);
  haptic("tap");
  haptic("saved");
  haptic("rejected");
  expect(vibrate.mock.calls).toEqual([[8], [[12, 40, 12]], [40]]);
});

it("stays still when switched off", () => {
  const vibrate = vi.fn();
  vi.stubGlobal("navigator", { vibrate });
  vi.mocked(getPrefs).mockReturnValueOnce({
    haptics: false,
  } as ReturnType<typeof getPrefs>);
  haptic("tap");
  expect(vibrate).not.toHaveBeenCalled();
});

it("does nothing where it is not supported", () => {
  vi.stubGlobal("navigator", {});
  expect(hasHaptics()).toBe(false);
  expect(() => haptic("tap")).not.toThrow();
});
