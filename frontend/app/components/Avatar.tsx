import { initials } from "../lib/balances";
import type { Color, ImageId, Member } from "../lib/client";
import { FacePhoto } from "./FacePhoto";
import { FACES } from "./tiles";

const SIZES = {
  18: "size-4.5 rounded-[3px] text-[0.6875rem]",
  28: "size-7 rounded text-[0.8125rem]",
  36: "size-9 rounded text-[0.9375rem]",
  44: "size-11 rounded text-[1.125rem]",
  52: "size-13 rounded text-[1.375rem]",
};
const EMOJI = {
  18: "",
  28: "text-[1rem]",
  36: "text-[1.25rem]",
  44: "text-[1.625rem]",
  52: "text-[1.875rem]",
};

/**
 * A square with the photo, else the emoji, else the initials, of which only one fits into a small one. The name stands
 * beside it, so this is decoration.
 */
export function Avatar({
  name,
  emoji,
  color,
  imageId,
  size = 36,
}: {
  name: string;
  emoji: string | null;
  color: Color;
  /** Missing in what an earlier version has saved. */
  imageId?: ImageId | null;
  size?: keyof typeof SIZES;
}) {
  return (
    <span
      aria-hidden="true"
      className={`keep-colors relative grid flex-none place-items-center overflow-hidden bg-face leading-none font-bold text-on ${FACES[color]} ${SIZES[size]} ${emoji ? EMOJI[size] : ""}`}
    >
      {emoji ?? [...initials(name)].slice(0, size < 36 ? 1 : 2)}
      {imageId && <FacePhoto id={imageId} />}
    </span>
  );
}

/** Several people side by side. Decoration: names or their number stand beside it. */
export function FaceRow({
  members,
  max = 5,
  size = 28,
}: {
  members: (Pick<Member, "id" | "name" | "emoji" | "color"> &
    Partial<Pick<Member, "imageId">>)[];
  max?: number;
  size?: keyof typeof SIZES;
}) {
  const more = members.length - max;
  return (
    <span
      aria-hidden="true"
      className="flex flex-none items-center gap-0.5 *:rounded-none *:first:rounded-l *:last:rounded-r"
    >
      {members.slice(0, max).map((member) => (
        <Avatar key={member.id} {...member} size={size} />
      ))}
      {more > 0 && <span className="pl-1.5 text-meta text-muted">+{more}</span>}
    </span>
  );
}
