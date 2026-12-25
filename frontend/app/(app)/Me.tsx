"use client";

import { Avatar } from "../components/Avatar";
import { Icon } from "../components/Icon";
import { useAppState } from "../hooks/data";

/** My avatar, or an icon of the same size while there is no profile. */
export function Me({ size }: { size: 28 | 40 }) {
  const profile = useAppState((state) => state.profile);
  if (profile) return <Avatar {...profile} size={size} />;
  return (
    <span
      className={`grid place-items-center rounded-full bg-muted ${size === 28 ? "size-7" : "size-10"}`}
    >
      <Icon name="you" size={size === 28 ? 16 : 20} />
    </span>
  );
}
