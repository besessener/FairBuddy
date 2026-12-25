import type { ReactNode } from "react";

import type { GroupId } from "../../lib/client";

export const ActivityFeed: (props: {
  groupId?: GroupId;
  limit?: number;
}) => ReactNode = () => null;
