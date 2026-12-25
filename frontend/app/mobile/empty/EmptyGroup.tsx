"use client";

import { AppLink } from "../../components/AppLink";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { groupUrl } from "../../lib/urls";
import type { Ask } from "./AskDialog";
import { messages } from "./messages";

/** What the group still needs: people, or a first expense. */
export function EmptyGroup({
  group,
  onAsk,
}: {
  group: Group;
  onAsk: (ask: Ask) => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const isAlone =
    group.members.filter(({ archived }) => !archived).length === 1;
  if (isAlone)
    return (
      <EmptyState title={t("alone")} body={t("aloneBody")}>
        <Button
          variant="primary"
          icon="friends"
          onClick={() => onAsk("people")}
        >
          {t("addPeople")}
        </Button>
        <Button icon="qr" onClick={() => onAsk("invite")}>
          {t("invite")}
        </Button>
      </EmptyState>
    );
  return (
    <EmptyState title={t("empty")} body={t("emptyBody")}>
      <AppLink
        href={groupUrl({ g: group.id, new: true })}
        overlay="push"
        className="button button-primary"
      >
        <Icon name="plus" />
        {c("addExpense")}
      </AppLink>
    </EmptyState>
  );
}
