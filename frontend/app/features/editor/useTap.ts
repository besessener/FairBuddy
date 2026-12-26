import { useRef } from "react";

/**
 * Tells a tap on a choice, which is the end of choosing, from the arrow keys, which only move. The `detail` of the
 * click would not: Safari leaves it at 0 when it was the label that was tapped.
 */
export function useTap() {
  const isKeyDown = useRef(false);
  const onKeyDown = () => {
    isKeyDown.current = true;
  };
  const release = () => {
    isKeyDown.current = false;
  };
  return {
    /** For the element around the choices. A key that was let go elsewhere ends with the next touch. */
    keys: { onKeyDown, onKeyUp: release, onPointerDown: release },
    isTap: () => !isKeyDown.current,
  };
}
