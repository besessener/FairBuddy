import { useFormat, useT } from "../../../hooks/i18n";
import { ApiError } from "../../../lib/data/retry";
import { LIMITS } from "../../../lib/domain/limits";
import { errorKey, errors } from "../../../lib/i18n/errors";
import { leftOut } from "./groups";
import { messages } from "./messages";

/** Why groups did not arrive. Null when trying again helps. */
export function useProblem(): (
  reason: unknown,
  groups: { name: string }[],
) => string | null {
  const t = useT(messages);
  const e = useT(errors);
  const format = useFormat();
  return (reason, groups) => {
    if (!(reason instanceof ApiError)) return null;
    const { code, fields } = reason;
    if (code === "id_taken") return t("elsewhere");
    if (code !== "limit_reached") return null;
    const names = leftOut(reason, groups);
    return names.length > 0
      ? t("tooLarge", {
          count: names.length,
          names: format.list(names),
          max: String(LIMITS.activeMembers),
        })
      : e(errorKey(code, fields));
  };
}
