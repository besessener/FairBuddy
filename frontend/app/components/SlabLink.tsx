import type { ComponentProps } from "react";

import { AppLink } from "./AppLink";
import { Icon, type IconName } from "./Icon";

/** Apart from `Slab`, because a link inside the app brings the layouts with it. */
export function SlabLink({
  icon = "arrow",
  className = "",
  children,
  ...rest
}: { icon?: IconName } & ComponentProps<typeof AppLink>) {
  return (
    <AppLink {...rest} className={`slab ${className}`}>
      <span className="min-w-0">{children}</span>
      <Icon name={icon} size={24} />
    </AppLink>
  );
}
