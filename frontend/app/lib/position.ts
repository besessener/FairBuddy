type Box = Pick<DOMRect, "top" | "bottom" | "right">;
type Size = { width: number; height: number };

const GAP = 4;
const MARGIN = 8;

/** Below the button and flush with its right edge; above it when there is no room below. */
export function menuPosition(
  button: Box,
  menu: Size,
  view: Size,
): { top: number; left: number } {
  const below = button.bottom + GAP;
  const above = button.top - GAP - menu.height;
  const fits = below + menu.height + MARGIN <= view.height;
  const rightmost = view.width - MARGIN - menu.width;
  return {
    top: Math.max(MARGIN, fits ? below : above),
    left: Math.max(MARGIN, Math.min(button.right - menu.width, rightmost)),
  };
}
