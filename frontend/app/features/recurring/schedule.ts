import type {
  ApiClient,
  Group,
  Rule,
  RuleTemplate,
  RuleUpdate,
} from "../../lib/client";
import { todayUtc } from "../../lib/clock";
import { membersOf } from "../../lib/domain/entry";
import { addDays } from "../../lib/domain/schedule";

/** Running rules by their next date, then paused ones, then those that are over. */
export function sortRules(rules: Rule[]): Rule[] {
  const rank = { active: 0, paused: 1, ended: 2 };
  return rules.toSorted(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      (a.next ?? "").localeCompare(b.next ?? "") ||
      a.template.title.localeCompare(b.template.title),
  );
}

export function updateOf(rule: Rule, change: Partial<RuleUpdate>): RuleUpdate {
  const { version, every, start, end, status, template } = rule;
  return {
    version,
    every,
    start,
    end,
    status: status === "paused" ? "paused" : "active",
    template,
    ...change,
  };
}

/**
 * Who pays now, after the one who paid has left. When everybody it was split between has left too, all who are
 * there share it.
 */
export function repaired(
  { template }: Rule,
  group: Group,
  payer: string,
): RuleTemplate {
  const active = group.members
    .filter(({ archived }) => !archived)
    .map(({ id }) => id);
  const { split } = template;
  const weights = "members" in split ? null : split.values;
  const isEmpty = !membersOf({ payers: {}, split }).some(
    (id) => active.includes(id) && weights?.[id] !== 0,
  );
  return {
    ...template,
    payers: { [payer]: template.amount },
    split: isEmpty ? { mode: "equal", members: active } : split,
  };
}

/** Only a rule whose people are all still there can be made again. */
export function canComeBack({ template }: Rule, group: Group): boolean {
  return membersOf(template).every((id) =>
    group.members.some((member) => member.id === id && !member.archived),
  );
}

/** Undo of a deletion: the same rule goes on where it stopped. */
export async function bringBack(
  client: ApiClient,
  group: string,
  { id, every, start, end, next, status, template }: Rule,
): Promise<void> {
  const isActive = status === "active" && next !== null;
  // A rule that did not run must not create anything between being made and being paused.
  const from = isActive ? next : addDays(todayUtc(), 2);
  const rule = { id, every, start, end, from, template };
  const { rule: made } = await client.createRule(group, rule);
  if (status === "paused" && made.status === "active") {
    await client.updateRule(group, id, updateOf(made, { status: "paused" }));
  }
}
