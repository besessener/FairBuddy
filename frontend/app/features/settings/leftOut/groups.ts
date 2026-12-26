import type { ApiError } from "../../../lib/data/retry";

/** The groups that did not fit. The error names them by paths such as `groups.1`. */
export function leftOut(
  { fields }: ApiError,
  groups: { name: string }[],
): string[] {
  return fields.flatMap(({ path, code }) => {
    const index = /^groups\.(\d+)$/.exec(path)?.[1];
    const group = index && groups[Number(index)];
    return group && code === "members" ? [group.name] : [];
  });
}
