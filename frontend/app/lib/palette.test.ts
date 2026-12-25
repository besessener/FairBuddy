import { expect, it, vi } from "vitest";

import { onOpenPalette, openPalette } from "./palette";

it("tells whoever renders the palette, until it is gone", () => {
  const listener = vi.fn();
  const stop = onOpenPalette(listener);
  openPalette();
  stop();
  openPalette();
  expect(listener).toHaveBeenCalledOnce();
});
