"""Recurring expenses: when they are due, under which id, and for whom."""

import calendar
import re
from datetime import date, timedelta
from typing import TYPE_CHECKING, Literal, NamedTuple, TypedDict

from fairbuddy_api.domain import limits
from fairbuddy_api.domain.ids import B32, encode_time, seed
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.domain.split import Item, Split, allocate, split_members

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Collection

type Interval = Literal["week", "month", "year"]

_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
_EPOCH = date(1970, 1, 1)
_DAY_MS = 86_400_000


class Due(NamedTuple):
    """Occurrence number k >= 0 and its day."""

    number: int
    day: date


class Template(TypedDict):
    """What a rule creates. See RuleTemplate in client.ts."""

    title: str
    note: str
    category: str
    amount: int
    payers: dict[str, int]
    split: Split


def parse_date(text: str) -> date | None:
    """Read YYYY-MM-DD and nothing else that ISO 8601 allows."""
    if not _DATE.fullmatch(text):
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def occurrence(start: date, every: Interval, k: int) -> date:
    """Due date number k >= 0, always computed from start, so that the 31st comes back after a short month."""
    if every == "week":
        return start + timedelta(weeks=k)
    months = start.year * 12 + start.month - 1 + k * (12 if every == "year" else 1)
    year, month = months // 12, months % 12 + 1
    return date(year, month, min(start.day, calendar.monthrange(year, month)[1]))


def occurrence_id(rule_id: str, k: int, due: date) -> str:
    """Return the same id for everyone who creates this occurrence."""
    turn = (seed(rule_id) + k) % 1024
    return encode_time((due - _EPOCH).days * _DAY_MS) + rule_id[10:24] + B32[turn // 32] + B32[turn % 32]


def next_due(start: date, every: Interval, end: date | None, not_before: date) -> Due | None:
    """Return the first occurrence on or after a day, or None when the rule has ended by then."""
    match every:
        case "week":
            k = (not_before - start).days // 7
        case "month":
            k = (not_before.year - start.year) * 12 + not_before.month - start.month
        case "year":
            k = not_before.year - start.year
    k = max(k, 0)
    try:
        if occurrence(start, every, k) < not_before:
            k += 1
        day = occurrence(start, every, k)
    except OverflowError, ValueError:
        # Python's calendar ends with the year 9999.
        return None
    return None if end and day > end else Due(k, day)


def check_schedule(start: date, end: date | None, begin: date, today: date) -> list[Problem]:
    """Check the days of a rule; begin is the field "from", by default the start."""
    problems = []
    if end and end < start:
        problems.append(Problem("end", Code.RANGE))
    if begin < today - timedelta(days=limits.DAYS_BACK):
        problems.append(Problem("from", Code.RANGE))
    return problems


def named_in(template: Template) -> set[str]:
    """Return everybody a template names."""
    return {*template["payers"], *split_members(template["split"])}


def _rename(values: dict[str, int], old: str, new: str) -> dict[str, int]:
    return {new if i == old else i: value for i, value in values.items()}


def _split_renamed(split: Split, old: str, new: str) -> Split:
    if split["mode"] == "equal" or split["mode"] == "items":
        members = [new if i == old else i for i in split["members"]]
        if split["mode"] == "equal":
            return {"mode": "equal", "members": members}
        items = [
            Item(name=item["name"], price=item["price"], units=_rename(item["units"], old, new))
            for item in split["items"]
        ]
        return {"mode": "items", "members": members, "items": items}
    return {"mode": split["mode"], "values": _rename(split["values"], old, new)}


def template_renamed(template: Template, old: str, new: str) -> Template:
    """Name another member instead of one. The other one must not be in the template yet."""
    payers = _rename(template["payers"], old, new)
    return {**template, "payers": payers, "split": _split_renamed(template["split"], old, new)}


def _split_for(split: Split, amount: int, active: Collection[str]) -> Split | None:
    if split["mode"] == "equal" or split["mode"] == "items":
        members = [i for i in split["members"] if i in active]
        if not members:
            return None
        if split["mode"] == "equal":
            return {"mode": "equal", "members": members}
        # An item whose people are all gone ends up without units, so it counts for everyone.
        items = [
            Item(
                name=item["name"],
                price=item["price"],
                units={i: n for i, n in item["units"].items() if i in active},
            )
            for item in split["items"]
        ]
        return {"mode": "items", "members": members, "items": items}
    values = {i: value for i, value in split["values"].items() if i in active}
    if not any(values.values()):
        return None
    if split["mode"] != "shares":
        values = allocate(amount if split["mode"] == "exact" else limits.PERCENT, values, 0)
    return {"mode": split["mode"], "values": values}


def template_for(template: Template, active: Collection[str]) -> Template | Literal["payer_left", "nobody_left"]:
    """Leave out everybody who is archived or gone, or say why the rule has to pause."""
    payers = {i: value for i, value in template["payers"].items() if i in active}
    if not payers:
        return "payer_left"
    split = _split_for(template["split"], template["amount"], active)
    if split is None:
        return "nobody_left"
    return {**template, "payers": allocate(template["amount"], payers, 0), "split": split}
