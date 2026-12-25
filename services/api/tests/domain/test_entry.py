"""Rules for entries that need a date, a stored version or archived members."""

from datetime import date

import pytest
from fairbuddy_api.domain.entry import Group, NewEntry, named, same_entry, validate_entry
from fairbuddy_api.domain.split import Split, ValuesSplit

GROUP = Group("EUR", active=["A", "B"], archived=["X", "Y"])
TODAY = date(2026, 6, 15)
ENTRY: NewEntry = {
    "id": "01JGENTRY00000000000000001",
    "kind": "expense",
    "title": "Dinner",
    "category": "food",
    "note": "",
    "date": "2026-06-15",
    "amount": 1000,
    "currency": "EUR",
    "rate": None,
    "baseAmount": 1000,
    "payers": {"A": 1000},
    "split": {"mode": "equal", "members": ["A", "B"]},
    "method": None,
}


def problems(change, stored=None):
    return validate_entry(ENTRY | change, GROUP, stored, TODAY)


@pytest.mark.parametrize("day", ["2000-01-01", "2026-06-15", "2027-06-16"])
def test_dates_in_range(day):
    assert problems({"date": day}) == []


@pytest.mark.parametrize(
    ("day", "code"),
    [
        ("1999-12-31", "range"),
        ("2027-06-17", "range"),
        ("2026-02-29", "format"),
        ("20260615", "format"),
        ("2026-W25-1", "format"),
        ("2026-06-15\n", "format"),
        ("2026-6-15", "format"),
        ("\u0662026-06-15", "format"),
        ("", "format"),
    ],
)
def test_other_dates(day, code):
    assert problems({"date": day}) == [("date", code)]


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        ({"amount": 0}, [("amount", "range")]),
        ({"amount": 100_000_000_001}, [("amount", "range")]),
        ({"baseAmount": 0}, [("baseAmount", "range")]),
        ({"currency": "XXX"}, [("currency", "format")]),
        ({"payers": {"A": 1}}, [("payers", "payer_sum")]),
        ({"payers": {"A": 999, "C": 1}}, [("payers", "unknown_member")]),
        ({"split": {"mode": "equal", "members": ["B", "C"]}}, [("split.members", "unknown_member")]),
        ({"split": {"mode": "shares", "values": {"B": 1, "C": 0}}}, [("split.values", "unknown_member")]),
        ({"split": {"mode": "equal", "members": []}}, [("split.members", "required")]),
        ({"split": {"mode": "shares", "values": {}}}, [("split.values", "weight_sum")]),
        ({"split": {"mode": "items", "members": ["A"], "items": []}}, [("split.items", "item_sum")]),
        (
            {
                "split": {
                    "mode": "items",
                    "members": ["A", "C"],
                    "items": [{"name": "Bread", "price": 1, "units": {}}],
                },
            },
            [("split.members", "unknown_member")],
        ),
        ({"category": None, "method": "cash"}, [("category", "payment_shape"), ("method", "payment_shape")]),
        ({"kind": "payment"}, [("split", "payment_shape")]),
        ({"baseAmount": 999}, [("baseAmount", "conversion_mismatch")]),
        (
            {"payers": {"C": 1}, "baseAmount": 5},
            [("payers", "payer_sum"), ("payers", "unknown_member"), ("baseAmount", "conversion_mismatch")],
        ),
    ],
)
def test_problems_name_the_field(change, expected):
    assert problems(change) == expected


@pytest.mark.parametrize(("count", "expected"), [(50, []), (51, [("payers", "payer_sum")])])
def test_at_most_fifty_payers(count, expected):
    people = [f"P{k}" for k in range(count)]
    entry = ENTRY | {"amount": count, "baseAmount": count, "payers": dict.fromkeys(people, 1)}
    assert validate_entry(entry, Group("EUR", active=[*people, "A", "B"], archived=[]), None, TODAY) == expected


def test_archived_members_stay_only_where_they_already_are():
    with_archived = {"split": {"mode": "equal", "members": ["A", "X"]}}
    refused = [("split.members", "archived_member")]
    assert problems(with_archived) == refused
    assert problems(with_archived, stored=ENTRY) == refused
    assert problems(with_archived, stored={**ENTRY, "payers": {"X": 1000}}) == []
    assert problems(with_archived, stored={**ENTRY, "payers": {"Y": 1000}}) == refused


def test_a_stored_entry_does_not_bring_deleted_members_back():
    stored = {**ENTRY, "payers": {"C": 1000}}
    assert problems({"payers": {"C": 1000}}, stored) == [("payers", "unknown_member")]


def test_named_members():
    split: ValuesSplit = {"mode": "shares", "values": {"B": 1, "C": 0}}
    assert named(ENTRY | {"split": split}) == {"A", "B", "C"}
    assert named(ENTRY) == {"A", "B"}


def test_same_entry_compares_only_what_people_enter():
    assert same_entry(ENTRY, {**ENTRY, "id": "other", "version": 7})
    for key in ENTRY.keys() - {"id"}:
        assert not same_entry(ENTRY, {**ENTRY, key: "other" if key != "split" else {"mode": "equal", "members": ["A"]}})


def test_the_order_of_the_members_says_nothing():
    turned: Split = {"mode": "equal", "members": ["B", "A"]}
    assert same_entry(ENTRY | {"split": {"mode": "equal", "members": ["A", "B"]}}, ENTRY | {"split": turned})
    shares: Split = {"mode": "shares", "values": {"A": 1}}
    assert not same_entry(ENTRY | {"split": shares}, ENTRY | {"split": {"mode": "shares", "values": {"A": 2}}})
