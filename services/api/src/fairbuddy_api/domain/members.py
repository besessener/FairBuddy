"""What happens to a group when people join, leave or disappear."""

from typing import TYPE_CHECKING, Literal, TypedDict

from fairbuddy_api.domain import limits
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.domain.split import values_code

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Collection, Mapping


class EqualDefault(TypedDict):
    """New expenses are split equally."""

    mode: Literal["equal"]


class ValuesDefault(TypedDict):
    """New expenses are split by these shares or basis points."""

    mode: Literal["shares", "percent"]
    values: dict[str, int]


type DefaultSplit = EqualDefault | ValuesDefault


class Spot(TypedDict):
    """The part of a member that decides who becomes owner."""

    user: str | None
    joinedAt: str


def default_color(member_id: str) -> str:
    """Return the colour of a spot without an account."""
    return limits.COLORS[sum(map(ord, member_id)) % len(limits.COLORS)]


def detach(balance: int, used: int) -> Literal["deleted", "archived", "open"]:
    """Return what becomes of a spot whose account leaves; used counts the entries that name it."""
    if not used:
        return "deleted"
    return "open" if balance else "archived"


def next_owner(members: Mapping[str, Spot]) -> str | None:
    """Return the spot whose account joined first, or None when no account is left."""
    accounts = [i for i, spot in members.items() if spot["user"] is not None]
    return min(accounts, key=lambda i: (members[i]["joinedAt"], i), default=None)


def default_split_with(split: DefaultSplit, member_id: str) -> DefaultSplit:
    """Return the default split after a member was added or reopened."""
    if split["mode"] == "shares":
        return {"mode": "shares", "values": {**split["values"], member_id: 1}}
    return {"mode": "equal"}


def default_split_without(split: DefaultSplit, member_id: str) -> DefaultSplit:
    """Return the default split after a member was deleted or archived."""
    if split["mode"] == "shares":
        values = {i: value for i, value in split["values"].items() if i != member_id}
        if any(values.values()):
            return {"mode": "shares", "values": values}
    return {"mode": "equal"}


def check_default_split(split: DefaultSplit, active: Collection[str], archived: Collection[str]) -> list[Problem]:
    """Check a default split. Unlike an entry it may never name archived members."""
    if split["mode"] == "equal":
        return []
    code = values_code(split["mode"], split["values"])
    codes = [code] if code else []
    gone = split["values"].keys() - set(active)
    codes += [Code.ARCHIVED_MEMBER if i in archived else Code.UNKNOWN_MEMBER for i in sorted(gone)]
    return [Problem("defaultSplit.values", code) for code in codes]
