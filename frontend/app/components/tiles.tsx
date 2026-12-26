import type { Color } from "../lib/client";

/** Sets the colour for `bg-face` and `bg-tint`. Written out, so that Tailwind finds the class names. */
export const FACES: Record<Color, string> = {
  marigold: "face-marigold",
  coral: "face-coral",
  rose: "face-rose",
  lilac: "face-lilac",
  sky: "face-sky",
  mint: "face-mint",
  lime: "face-lime",
  sand: "face-sand",
};
