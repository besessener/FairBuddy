import type { Color } from "../lib/client";
import { initials } from "../lib/balances";
import { TILES } from "./tiles";

const SIZES = {
  28: "size-7 text-[0.75rem]",
  40: "size-10 text-[0.9375rem]",
  64: "size-16 text-[1.5rem]",
};
const EMOJI = {
  28: "text-[1rem]",
  40: "text-[1.375rem]",
  64: "text-[2.25rem]",
};

/** The emoji, else the initials, of which only one fits into the smallest. The name stands beside it, so this is decoration. */
export function Avatar({
  name,
  emoji,
  color,
  size = 40,
}: {
  name: string;
  emoji: string | null;
  color: Color;
  size?: keyof typeof SIZES;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-full font-display leading-none font-bold text-[#20241a] ${TILES[color]} ${SIZES[size]} ${emoji ? EMOJI[size] : ""}`}
    >
      {emoji ?? [...initials(name)].slice(0, size === 28 ? 1 : 2)}
    </span>
  );
}
