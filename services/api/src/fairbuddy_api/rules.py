"""Recurring expenses. There is no scheduler: whoever looks at a group next creates what is due."""

from datetime import date, timedelta
from typing import TYPE_CHECKING, Any, cast

from aws_lambda_powertools import Logger

from fairbuddy_api import clock, entries, store
from fairbuddy_api.domain import limits
from fairbuddy_api.domain.entry import Group as EntryGroup
from fairbuddy_api.domain.entry import NewEntry, validate_entry
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.domain.schedule import (
    Template,
    check_schedule,
    named_in,
    next_due,
    occurrence_id,
    template_for,
    template_renamed,
)
from fairbuddy_api.errors import ApiError, Refusal, check, limit_reached
from fairbuddy_api.ledger import Edit, Group, load, load_group
from fairbuddy_api.store import ChangedError

if TYPE_CHECKING:  # pragma: no mutate
    from fairbuddy_api.domain.schedule import Due
    from fairbuddy_api.schemas import RuleInput, RuleUpdate
    from fairbuddy_api.store import Item

logger = Logger(child=True)

MOST_AT_ONCE = 24
_ONE_DAY = timedelta(days=1)


def view(item: Item) -> dict[str, Any]:
    """Return Rule of client.ts."""
    shown = ("every", "start", "end", "status", "reason", "template")
    return {
        "id": store.id_of(item),
        "version": item["version"],
        "next": item.get("next"),
        **{key: item["data"][key] for key in shown},
    }


def _about(item: Item, group: Group) -> dict[str, Any]:
    template = item["data"]["template"]
    return {
        "id": store.id_of(item),
        **{key: template[key] for key in ("title", "category", "amount")},
        "currency": group.settings["currency"],
    }


def _entry(template: Template, currency: str, day: str, entry_id: str) -> NewEntry:
    """Return the expense that a template stands for."""
    return {
        **template,
        "id": entry_id,
        "kind": "expense",
        "date": day,
        "currency": currency,
        "rate": None,
        "baseAmount": template["amount"],
        "method": None,
    }


def _next(data: dict[str, Any], not_before: date) -> Due | None:
    end = data["end"] and date.fromisoformat(data["end"])
    return next_due(date.fromisoformat(data["start"]), data["every"], end, not_before)


def _next_day(data: dict[str, Any], not_before: date) -> str | None:
    due = _next(data, not_before)
    return due.day.isoformat() if due else None


def _set_next_due(edit: Edit, rules: list[Item]) -> None:
    """Let the group know when one of these rules, which are all it has, is due next."""
    days = [rule["next"] for rule in rules if rule["data"]["status"] == "active" and rule.get("next")]
    edit.seen["nextDue"] = edit.group.header.get("nextDue")
    edit.changes["nextDue"] = min(days, default=None)


# ---------------------------------------------------------------- creating what is due


def _create(group: Group, rules: list[Item], rule: Item, first_of: str | None) -> tuple[Group, list[Item]]:
    """Create one occurrence and move its rule on, or pause the rule when nobody is left to pay."""
    data, day = rule["data"], date.fromisoformat(rule["next"])
    template = template_for(data["template"], group.active())
    edit = Edit(group)
    version = rule["version"]
    if isinstance(template, str):
        paused = {**data, "status": "paused", "reason": template}
        new = {**rule, "version": version + 1, "data": paused}
        edit.add["version"] = 1
        edit.tell("rule.paused", None, rule=_about(rule, group))
        edit.actions.append(store.update_item(store.key_of(rule), {"data": paused}, version))
    else:
        after = _next_day(data, day + _ONE_DAY)
        moved = {"next": after, "data": {**data, "last": rule["next"], "status": "active" if after else "ended"}}
        new = {**rule, **moved}
        seen = {"version": version, "next": rule["next"]}
        edit.actions.append(store.update_item(store.key_of(rule), moved, seen=seen))
        rule_id = store.id_of(rule)
        entry_id = occurrence_id(rule_id, cast("Due", _next(data, day)).number, day)
        if store.get(store.entry_key(group.id, entry_id)) is None:
            entry = _entry(template, group.settings["currency"], rule["next"], entry_id)
            # What comes with a new rule is made by whoever adds it.
            actor = group.actor() if rule_id == first_of else None
            entries.tell_created(edit, entries.add(edit, entry, actor, rule_id))
    rules = [new if other is rule else other for other in rules]
    _set_next_due(edit, rules)
    return edit.save(), rules


def _first_due(rules: list[Item], first_of: str | None) -> Item | None:
    """Return the rule that is due first. The new rule `first_of` may be a day early with its first expense."""
    today = clock.today()

    def is_due(rule: Item) -> bool:
        is_first = store.id_of(rule) == first_of and rule["data"]["last"] is None
        latest = today + _ONE_DAY if is_first else today
        return rule["data"]["status"] == "active" and rule["next"] <= latest.isoformat()

    return min(filter(is_due, rules), key=lambda rule: rule["next"], default=None)


def create_due(group: Group, most: int = MOST_AT_ONCE, first_of: str | None = None) -> Group:
    """Create what is due, oldest first. A failure is logged and never spoils the read around it.

    `first_of` is the rule that this very request adds.
    """
    if group.header["entries"] >= limits.ENTRIES:
        return group
    if first_of is None and group.header.get("nextDue", "~") > clock.today().isoformat():
        return group
    try:
        rules = _read_rules(group)
        for _ in range(most):
            rule = _first_due(rules, first_of)
            if rule is None or group.header["entries"] >= limits.ENTRIES:
                break
            try:
                group, rules = _create(group, rules, rule, first_of)
            except ChangedError:
                # Somebody else was faster or changed something. Look again.
                group = load_group(group.id, group.user)
                rules = _read_rules(group)
    except Exception:
        logger.exception("recurring_failed", group_id=group.id)
    return group


def _without_gone(rule: Item, group: Group) -> Item:
    """Leave out people who are no longer in the group. Spots that rules name stay, but they have not always done so."""
    template = rule["data"]["template"]
    if named_in(template) <= group.members.keys():
        return rule
    left = template_for(template, group.members)
    return rule if isinstance(left, str) else {**rule, "data": {**rule["data"], "template": left}}


def _read_rules(group: Group) -> list[Item]:
    if not group.header["rules"]:
        return []
    return [_without_gone(rule, group) for rule in store.of_group(group.id, "RULE")]


# ---------------------------------------------------------------- people who go or change their spot


def count_naming(group: Group, member_id: str) -> int:
    """Return how many rules name somebody."""
    return sum(1 for rule in _read_rules(group) if member_id in named_in(rule["data"]["template"]))


def hand_over(edit: Edit, old: str, new: str) -> None:
    """Let all rules name another spot instead of one. Refused when a rule names both."""
    for rule in _read_rules(edit.group):
        data = rule["data"]
        people = named_in(data["template"])
        if old not in people:
            continue
        if new in people:
            raise ApiError(Refusal.SPOT_IN_USE)
        changes = {"data": {**data, "template": template_renamed(data["template"], old, new)}}
        seen = {"next": rule.get("next")}
        edit.actions.append(store.update_item(store.key_of(rule), changes, rule["version"], seen=seen))


# ---------------------------------------------------------------- operations


def list_rules(group_id: str, user: str) -> dict[str, Any]:
    """Return all rules of a group."""
    group = load_group(group_id, user)
    return {"items": [view(rule) for rule in _read_rules(group)]}


def _check_template(template: Template, group: Group, stored: Template | None) -> list[Problem]:
    """Check a template like the expense it stands for. Archived members may stay in one that names them already."""
    if template == stored:
        return []
    today, currency = clock.today(), group.settings["currency"]
    entry, old = (_entry(each, currency, today.isoformat(), "") if each else None for each in (template, stored))
    known = EntryGroup(currency, group.active(), group.archived())
    problems = validate_entry(cast("NewEntry", entry), known, old, today)
    # The base amount is only a copy of the amount here.
    return [Problem(f"template.{path}", code) for path, code in problems if path != "baseAmount"]


def _check(wanted: RuleInput | RuleUpdate, begin: date, group: Group, stored: Template | None = None) -> Template:
    template = wanted.data()["template"]
    end = date.fromisoformat(wanted.end) if wanted.end else None
    schedule = check_schedule(date.fromisoformat(wanted.start), end, begin, clock.today())
    check([*schedule, *_check_template(template, group, stored)])
    return template


def _result(group: Group, rule_id: str) -> dict[str, Any]:
    rule = cast("Item", store.get(store.rule_key(group.id, rule_id)))
    return {"rule": view(_without_gone(rule, group)), "group": group.view()}


@store.until_unchanged
def _add_rule(group_id: str, user: str, wanted: RuleInput) -> tuple[Group, bool]:
    group, (stored,) = load(group_id, user, store.rule_key(group_id, wanted.id))
    if stored:
        return group, False
    begin = wanted.begin or wanted.start
    template = _check(wanted, date.fromisoformat(begin), group)
    rules = _read_rules(group)
    if len(rules) >= limits.RULES:
        raise limit_reached(Code.RULES)
    data = {
        "every": wanted.every,
        "start": wanted.start,
        "end": wanted.end,
        "from": begin,
        "last": None,
        "reason": None,
        "template": template,
    }
    first = _next_day(data, date.fromisoformat(begin))
    data["status"] = "active" if first else "ended"
    rule = store.new_item(store.rule_key(group_id, wanted.id), version=1, next=first, data=data)
    edit = Edit(group)
    edit.add.update({"version": 1, "rules": 1})
    edit.actions.append(store.add_item(rule))
    _set_next_due(edit, [*rules, rule])
    edit.tell("rule.created", group.actor(), rule=_about(rule, group))
    return edit.save(), True


def create_rule(group_id: str, user: str, wanted: RuleInput) -> tuple[dict[str, Any], bool]:
    """Add a rule and create what is due. Returns the stored one and whether it is new.

    The first expense may be due tomorrow: the day of whoever asks can have begun before it does in UTC.
    """
    group, is_new = _add_rule(group_id, user, wanted)
    if is_new:
        group = create_due(group, first_of=wanted.id)
    return _result(group, wanted.id), is_new


def _go_on(rule: Item, wanted: RuleUpdate, begin: str) -> date:
    """Return the first day on which a changed rule may create something.

    It never repeats what it has created, and neither another schedule nor going on after a pause or after the end adds
    days that are over.
    """
    data, today = rule["data"], clock.today()
    is_same_schedule = (data["every"], data["start"]) == (wanted.every, wanted.start)
    if is_same_schedule and "next" in rule:
        day = date.fromisoformat(rule["next"])
    elif data["last"]:
        day = max(date.fromisoformat(data["last"]) + _ONE_DAY, today)
    else:
        # Nothing was created yet. A start long ago must not create years of expenses.
        first = date.fromisoformat(max(begin, wanted.start))
        day = max(first, today - timedelta(days=limits.DAYS_BACK))
    is_resumed = data["status"] != "active" and wanted.status == "active"
    return max(day, today) if is_resumed else day


@store.until_unchanged
def _change_rule(group_id: str, user: str, rule_id: str, wanted: RuleUpdate) -> Group:
    group, (rule,) = load(group_id, user, store.rule_key(group_id, rule_id))
    if rule is None:
        raise ApiError(Refusal.NOT_FOUND)
    rule = _without_gone(rule, group)
    old = rule["data"]
    given = wanted.data()
    if all(old[key] == given[key] for key in ("every", "start", "end", "status", "template")):
        return group
    if wanted.version != rule["version"]:
        raise ApiError(Refusal.VERSION_CONFLICT, current=view(rule))
    template = _check(wanted, clock.today(), group, old["template"])
    # Unless it was set apart, the day on which a rule begins to create something moves with its start.
    begin = wanted.start if old["from"] == old["start"] else old["from"]
    data = {**old, "every": wanted.every, "start": wanted.start, "end": wanted.end, "from": begin, "template": template}
    following = _next_day(data, _go_on(rule, wanted, begin))
    data |= {"status": wanted.status if following else "ended", "reason": None}
    changes = {"next": following, "data": data}
    new = {**rule, **changes}
    edit = Edit(group)
    edit.add["version"] = 1
    seen = {"next": rule.get("next")}
    edit.actions.append(store.update_item(store.key_of(rule), changes, rule["version"], seen=seen))
    _set_next_due(edit, [new if store.id_of(other) == rule_id else other for other in _read_rules(group)])
    edit.tell("rule.updated", group.actor(), rule=_about(new, group))
    return edit.save()


def update_rule(group_id: str, user: str, rule_id: str, wanted: RuleUpdate) -> dict[str, Any]:
    """Change what a rule will create. What it has created stays."""
    return _result(create_due(_change_rule(group_id, user, rule_id, wanted)), rule_id)


@store.until_unchanged
def delete_rule(group_id: str, user: str, rule_id: str, version: int) -> dict[str, Any]:
    """Remove a rule. What it has created stays. A rule that is gone is fine, so the request can be repeated."""
    group, (rule,) = load(group_id, user, store.rule_key(group_id, rule_id))
    if rule is None:
        return group.view()
    if version != rule["version"]:
        raise ApiError(Refusal.VERSION_CONFLICT, current=view(_without_gone(rule, group)))
    edit = Edit(group)
    edit.add.update({"version": 1, "rules": -1})
    edit.actions.append(store.delete_item(store.key_of(rule), version))
    _set_next_due(edit, [other for other in _read_rules(group) if store.id_of(other) != rule_id])
    edit.tell("rule.deleted", group.actor(), rule=_about(rule, group))
    return edit.save().view()
