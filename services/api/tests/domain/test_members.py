"""Joining, leaving and the default split."""

import pytest
from fairbuddy_api.domain.members import (
    DefaultSplit,
    Spot,
    check_default_split,
    default_color,
    default_split_with,
    default_split_without,
    detach,
    next_owner,
)

EQUAL: DefaultSplit = {"mode": "equal"}


@pytest.mark.parametrize(
    ("member_id", "color"),
    [
        ("01JGMEMBER000000000000ADA0", "marigold"),
        ("01JGMEMBER000000000000ADA1", "coral"),
        ("01JGMEMBER000000000000ADA6", "lime"),
        ("01JGMEMBER000000000000ADA7", "sand"),
    ],
)
def test_default_color(member_id, color):
    assert default_color(member_id) == color


@pytest.mark.parametrize(
    ("balance", "used", "result"),
    [(0, 0, "deleted"), (0, 1, "archived"), (5, 2, "open"), (-5, 1, "open")],
)
def test_detach(balance, used, result):
    assert detach(balance, used) == result


def test_the_account_that_joined_first_becomes_owner():
    members: dict[str, Spot] = {
        "D": {"user": None, "joinedAt": "2026-01-01T00:00:00Z"},
        "C": {"user": "mia", "joinedAt": "2026-01-02T00:00:00Z"},
        "B": {"user": "ben", "joinedAt": "2026-01-02T00:00:00Z"},
        "A": {"user": "ada", "joinedAt": "2026-01-03T00:00:00Z"},
    }
    assert next_owner(members) == "B"
    assert next_owner({"D": members["D"]}) is None


def test_default_split_after_somebody_joins():
    shares: DefaultSplit = {"mode": "shares", "values": {"A": 2}}
    assert default_split_with(shares, "B") == {"mode": "shares", "values": {"A": 2, "B": 1}}
    assert default_split_with({"mode": "percent", "values": {"A": 10000}}, "B") == EQUAL
    assert default_split_with(EQUAL, "B") == EQUAL


def test_default_split_after_somebody_leaves():
    shares: DefaultSplit = {"mode": "shares", "values": {"A": 2, "B": 1, "C": 0}}
    assert default_split_without(shares, "B") == {"mode": "shares", "values": {"A": 2, "C": 0}}
    assert default_split_without({"mode": "shares", "values": {"A": 2, "C": 0}}, "A") == EQUAL
    assert default_split_without({"mode": "percent", "values": {"A": 5000, "B": 5000}}, "C") == EQUAL
    assert default_split_without(EQUAL, "A") == EQUAL


@pytest.mark.parametrize(
    ("split", "codes"),
    [
        (EQUAL, []),
        ({"mode": "shares", "values": {"A": 1, "B": 0}}, []),
        ({"mode": "percent", "values": {"A": 4000, "B": 6000}}, []),
        ({"mode": "shares", "values": {"A": 0}}, ["weight_sum"]),
        ({"mode": "percent", "values": {"A": 9999}}, ["percent_sum"]),
        ({"mode": "shares", "values": {"A": 1, "X": 1}}, ["archived_member"]),
        ({"mode": "shares", "values": {"Z": 100, "X": 1}}, ["range", "archived_member", "unknown_member"]),
    ],
)
def test_check_default_split(split, codes):
    assert check_default_split(split, active=["A", "B"], archived=["X"]) == [
        ("defaultSplit.values", code) for code in codes
    ]
