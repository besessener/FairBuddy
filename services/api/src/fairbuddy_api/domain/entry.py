"""Expenses, money back and payments: what they do to balances and when they are valid."""

import re
from datetime import date, timedelta
from typing import TYPE_CHECKING, Any, Literal, NamedTuple, NotRequired, TypedDict

from fairbuddy_api.domain import limits
from fairbuddy_api.domain.currencies import EXPONENTS, convert
from fairbuddy_api.domain.ids import seed
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.domain.schedule import parse_date
from fairbuddy_api.domain.split import Split, allocate, names_path, split_code, split_members, split_weights

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Collection, Mapping

_RATE = re.compile(r"[0-9]{1,9}(\.[0-9]{1,12})?")


class EntryInput(TypedDict):
    """What people enter. See EntryInput in client.ts."""

    kind: Literal["expense", "refund", "payment"]
    title: str
    category: str | None
    note: str
    date: str
    amount: int
    currency: str
    rate: str | None
    baseAmount: int
    payers: dict[str, int]
    split: Split
    method: str | None


class NewEntry(EntryInput):
    """An entry with its id, which also decides who gets the odd cent."""

    id: str
    baseCurrency: NotRequired[str | None]


class Group(NamedTuple):
    """What the rules for entries need to know about a group."""

    currency: str
    active: Collection[str]
    archived: Collection[str]


class Effect(TypedDict):
    """What an entry does, in the group's currency. The deltas have no zeros."""

    paid: dict[str, int]
    shares: dict[str, int]
    deltas: dict[str, int]


def effect(entry: NewEntry) -> Effect:
    """Work out who paid, who owes and how every balance changes."""
    turn = seed(entry["id"])
    paid = allocate(entry["baseAmount"], entry["payers"], turn)
    shares = allocate(entry["baseAmount"], split_weights(entry["split"]), turn)
    sign = -1 if entry["kind"] == "refund" else 1
    deltas = {i: sign * (paid.get(i, 0) - shares.get(i, 0)) for i in paid.keys() | shares.keys()}
    return {"paid": paid, "shares": shares, "deltas": {i: d for i, d in deltas.items() if d}}


def named(entry: EntryInput) -> set[str]:
    """Return everybody an entry names, also those with a share of 0."""
    return {*entry["payers"], *split_members(entry["split"])}


def _plain(entry: Mapping[str, Any]) -> dict[str, object]:
    """Return the input alone. In which order the members of a split are listed says nothing."""
    split = entry["split"]
    members = {"members": sorted(split["members"])} if "members" in split else {}
    return {key: entry[key] for key in EntryInput.__required_keys__} | {"split": {**split, **members}}


def same_entry(a: Mapping[str, Any], b: Mapping[str, Any]) -> bool:
    """Tell whether both hold the same input. Other keys, such as the version, do not matter."""
    return _plain(a) == _plain(b)


def _range_problems(entry: EntryInput, today: date) -> list[Problem]:
    problems = [Problem(key, Code.RANGE) for key in ("amount", "baseAmount") if not 1 <= entry[key] <= limits.AMOUNT]
    day = parse_date(entry["date"])
    if day is None:
        problems.append(Problem("date", Code.FORMAT))
    elif not limits.FIRST_DATE <= day <= today + timedelta(days=limits.DAYS_AHEAD):
        problems.append(Problem("date", Code.RANGE))
    if entry["currency"] not in EXPONENTS:
        problems.append(Problem("currency", Code.FORMAT))
    return problems


def _payers_fit(entry: EntryInput) -> bool:
    paid = entry["payers"].values()
    return len(paid) <= limits.PAYERS and all(value >= 1 for value in paid) and sum(paid) == entry["amount"]


def _member_problems(entry: EntryInput, group: Group, stored: EntryInput | None) -> list[Problem]:
    allowed = {*group.active, *(named(stored).intersection(group.archived) if stored else ())}
    people = {"payers": entry["payers"].keys(), names_path(entry["split"]): split_members(entry["split"])}
    return [
        Problem(path, Code.ARCHIVED_MEMBER if member in group.archived else Code.UNKNOWN_MEMBER)
        for path, members in people.items()
        for member in members
        if member not in allowed
    ]


def _is_payment(entry: EntryInput) -> bool:
    split = entry["split"]
    return (
        entry["category"] is None
        and entry["method"] is not None
        and split["mode"] == "exact"
        and len(entry["payers"]) == 1
        and len(split["values"]) == 1
        and entry["payers"].keys() != split["values"].keys()
    )


def _shape_problems(entry: EntryInput) -> list[Problem]:
    if entry["kind"] == "payment":
        return [] if _is_payment(entry) else [Problem("split", Code.PAYMENT_SHAPE)]
    wrong = {"category": entry["category"] is None, "method": entry["method"] is not None}
    return [Problem(path, Code.PAYMENT_SHAPE) for path, is_wrong in wrong.items() if is_wrong]


def _is_converted(entry: EntryInput, base_currency: str) -> bool:
    rate = entry["rate"]
    if entry["currency"] == base_currency:
        return rate is None and entry["baseAmount"] == entry["amount"]
    if rate is None:
        return True
    return (
        _RATE.fullmatch(rate) is not None
        and convert(entry["amount"], rate, EXPONENTS[entry["currency"]], EXPONENTS[base_currency])
        == entry["baseAmount"]
    )


def validate_entry(entry: EntryInput, group: Group, stored: EntryInput | None, today: date) -> list[Problem]:
    """Check everything but texts, enum values and types. An empty list means valid.

    Archived members are only allowed where the stored entry already names them.
    """
    if problems := _range_problems(entry, today):
        return problems
    if not _payers_fit(entry):
        problems.append(Problem("payers", Code.PAYER_SUM))
    split = entry["split"]
    if code := split_code(split, entry["amount"]):
        problems.append(Problem("split.items" if split["mode"] == "items" else names_path(split), code))
    problems += _member_problems(entry, group, stored)
    problems += _shape_problems(entry)
    if not _is_converted(entry, group.currency):
        problems.append(Problem("baseAmount", Code.CONVERSION_MISMATCH))
    return problems
