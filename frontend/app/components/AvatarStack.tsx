import type { Member } from "../lib/client";
import { Avatar } from "./Avatar";

/** Decoration: the number of people stands beside it. */
export function AvatarStack({
  members,
  max = 5,
}: {
  members: Member[];
  max?: number;
}) {
  const more = members.length - max;
  return (
    <span aria-hidden="true" className="flex -space-x-2">
      {members.slice(0, max).map((member) => (
        <span
          key={member.id}
          className="rounded-full border-2 border-background"
        >
          <Avatar {...member} size={28} />
        </span>
      ))}
      {more > 0 && (
        <span className="grid h-8 min-w-8 place-items-center rounded-full border-2 border-background bg-muted px-1 text-[0.75rem] font-semibold">
          +{more}
        </span>
      )}
    </span>
  );
}
