"""Splitting an amount without losing a cent."""

import math
from typing import TYPE_CHECKING, Literal, TypedDict

from fairbuddy_api.domain import limits
from fairbuddy_api.domain.problems import Code

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Collection, Mapping


class Item(TypedDict):
    """A line of a bill. Empty units: for everyone who takes part."""

    name: str
    price: int
    units: dict[str, int]


class EqualSplit(TypedDict):
    """Everybody pays the same."""

    mode: Literal["equal"]
    members: list[str]


class ValuesSplit(TypedDict):
    """Shares, basis points or amounts per member."""

    mode: Literal["shares", "percent", "exact"]
    values: dict[str, int]


class ItemsSplit(TypedDict):
    """An itemised bill."""

    mode: Literal["items"]
    members: list[str]
    items: list[Item]


type Split = EqualSplit | ValuesSplit | ItemsSplit


def allocate(total: int, weights: Mapping[str, int], turn: int) -> dict[str, int]:
    """Split total >= 0 by integer weights >= 0 whose sum is > 0.

    The units left over go to the largest remainders; among equal ones, turn says who is first.
    """
    whole = sum(weights.values())
    ids = sorted(i for i in weights if weights[i] > 0)
    parts = [(*divmod(total * weights[i], whole), (k - turn) % len(ids), i) for k, i in enumerate(ids)]
    left = total - sum(share for share, *_ in parts)
    out = dict.fromkeys(weights, 0)
    for rank, (share, _, _, i) in enumerate(sorted(parts, key=lambda p: (-p[1], p[2]))):
        out[i] = share + (rank < left)
    return out


def split_weights(split: Split) -> dict[str, int]:
    """Return what each member's part is proportional to."""
    if split["mode"] == "equal":
        return dict.fromkeys(split["members"], 1)
    if split["mode"] != "items":
        return split["values"]
    units = [item["units"] or dict.fromkeys(split["members"], 1) for item in split["items"]]
    scale = math.lcm(*(sum(u.values()) for u in units))
    weights = dict.fromkeys(split["members"], 0)
    for item, u in zip(split["items"], units, strict=True):
        for i, count in u.items():
            weights[i] += item["price"] * count * (scale // sum(u.values()))
    return weights


def names_path(split: Split) -> str:
    """Return the field that holds the members."""
    return "split.members" if split["mode"] == "equal" or split["mode"] == "items" else "split.values"


def split_members(split: Split) -> Collection[str]:
    """Return everybody the split names."""
    return split["members"] if split["mode"] == "equal" or split["mode"] == "items" else split["values"].keys()


def _items_code(split: ItemsSplit) -> Code | None:
    items, members = split["items"], set(split["members"])
    if (
        len(items) > limits.ITEMS
        or any(not 0 <= item["price"] <= limits.AMOUNT for item in items)
        or any(not 1 <= count <= limits.UNITS for item in items for count in item["units"].values())
    ):
        return Code.RANGE
    if (
        sum(item["price"] for item in items) == 0
        or not members
        or len(members) < len(split["members"])
        or any(not item["units"].keys() <= members for item in items)
    ):
        return Code.ITEM_SUM
    return None


def values_code(mode: Literal["shares", "percent"], values: Mapping[str, int]) -> Code | None:
    """Return what is wrong with shares or basis points."""
    if any(not 0 <= value <= (limits.SHARE if mode == "shares" else limits.PERCENT) for value in values.values()):
        return Code.RANGE
    whole = sum(values.values())
    if mode == "shares":
        return None if whole else Code.WEIGHT_SUM
    return None if whole == limits.PERCENT else Code.PERCENT_SUM


def split_code(split: Split, amount: int) -> Code | None:
    """Return what is wrong with a split of this amount."""
    if split["mode"] == "equal":
        return None if split["members"] and len(set(split["members"])) == len(split["members"]) else Code.REQUIRED
    if split["mode"] == "items":
        return _items_code(split)
    if split["mode"] == "exact":
        values = split["values"].values()
        return None if sum(values) == amount and all(value >= 0 for value in values) else Code.EXACT_SUM
    return values_code(split["mode"], split["values"])
