"""Rules: when they are due, when they end and who is left."""

from datetime import date

import pytest
from fairbuddy_api.domain.schedule import (
    Template,
    check_schedule,
    named_in,
    next_due,
    parse_date,
    template_for,
    template_renamed,
)

START = date(2027, 1, 31)
TEMPLATE: Template = {
    "title": "Rent",
    "note": "",
    "category": "home",
    "amount": 1000,
    "payers": {"A": 1000},
    "split": {"mode": "equal", "members": ["A", "B", "C"]},
}


def test_parse_date():
    assert parse_date("2028-02-29") == date(2028, 2, 29)
    assert parse_date("2027-02-29") is None
    assert parse_date("20280229") is None


@pytest.mark.parametrize(
    ("every", "not_before", "expected"),
    [
        ("month", date(2026, 1, 1), (0, START)),
        ("month", START, (0, START)),
        ("month", date(2027, 2, 1), (1, date(2027, 2, 28))),
        ("month", date(2027, 2, 28), (1, date(2027, 2, 28))),
        ("month", date(2027, 3, 1), (2, date(2027, 3, 31))),
        ("month", date(2029, 1, 31), (24, date(2029, 1, 31))),
        ("week", date(2027, 2, 7), (1, date(2027, 2, 7))),
        ("week", date(2027, 2, 8), (2, date(2027, 2, 14))),
        ("year", date(2028, 1, 31), (1, date(2028, 1, 31))),
        ("year", date(2028, 2, 1), (2, date(2029, 1, 31))),
    ],
)
def test_next_due(every, not_before, expected):
    assert next_due(START, every, None, not_before) == expected


def test_a_rule_ends_after_its_last_day():
    assert next_due(START, "month", date(2027, 2, 28), date(2027, 2, 1)) == (1, date(2027, 2, 28))
    assert next_due(START, "month", date(2027, 3, 1), date(2027, 2, 1)) == (1, date(2027, 2, 28))
    assert next_due(START, "month", date(2027, 2, 27), date(2027, 2, 1)) is None


@pytest.mark.parametrize("every", ["week", "month", "year"])
def test_a_rule_ends_with_the_calendar(every):
    last = date(9999, 12, 31)
    assert next_due(last, every, None, START) == (0, last)
    assert next_due(date(9999, 12, 30), every, None, last) is None


def test_check_schedule():
    today = date(2027, 6, 15)
    oldest = date(2026, 6, 14)
    assert check_schedule(START, None, START, today) == []
    assert check_schedule(START, date(2027, 1, 31), oldest, today) == []
    assert check_schedule(START, date(2027, 2, 1), date(2028, 1, 1), today) == []
    assert check_schedule(START, date(2027, 1, 30), date(2026, 6, 13), today) == [("end", "range"), ("from", "range")]


@pytest.mark.parametrize(
    ("change", "active", "expected"),
    [
        ({}, "ABC", {}),
        ({}, "AC", {"split": {"mode": "equal", "members": ["A", "C"]}}),
        (
            {"split": {"mode": "shares", "values": {"A": 2, "B": 1, "C": 3}}},
            "AC",
            {"split": {"mode": "shares", "values": {"A": 2, "C": 3}}},
        ),
        (
            {"split": {"mode": "percent", "values": {"A": 2000, "B": 4000, "C": 4000}}},
            "AC",
            {"split": {"mode": "percent", "values": {"A": 3333, "C": 6667}}},
        ),
        (
            {"split": {"mode": "exact", "values": {"A": 100, "B": 700, "C": 200}}},
            "AC",
            {"split": {"mode": "exact", "values": {"A": 333, "C": 667}}},
        ),
        (
            {"payers": {"A": 300, "B": 600, "C": 100}, "split": {"mode": "equal", "members": ["A"]}},
            "AC",
            {"payers": {"A": 750, "C": 250}},
        ),
        (
            {
                "amount": 1001,
                "payers": {"A": 1, "B": 999, "C": 1},
                "split": {"mode": "exact", "values": {"A": 1, "B": 999, "C": 1}},
            },
            "AC",
            {"payers": {"A": 501, "C": 500}, "split": {"mode": "exact", "values": {"A": 501, "C": 500}}},
        ),
        (
            {
                "split": {
                    "mode": "items",
                    "members": ["A", "B", "C"],
                    "items": [
                        {"name": "Internet", "price": 500, "units": {"B": 1}},
                        {"name": "Power", "price": 500, "units": {"B": 2, "C": 1}},
                    ],
                },
            },
            "AC",
            {
                "split": {
                    "mode": "items",
                    "members": ["A", "C"],
                    "items": [
                        {"name": "Internet", "price": 500, "units": {}},
                        {"name": "Power", "price": 500, "units": {"C": 1}},
                    ],
                },
            },
        ),
    ],
)
def test_a_rule_goes_on_without_those_who_left(change, active, expected):
    template = TEMPLATE | change
    assert template_for(template, active) == {**template, **expected}


@pytest.mark.parametrize(
    ("split", "active", "reason"),
    [
        (TEMPLATE["split"], "BC", "payer_left"),
        ({"mode": "equal", "members": ["B"]}, "AC", "nobody_left"),
        ({"mode": "items", "members": ["B"], "items": []}, "AC", "nobody_left"),
        ({"mode": "shares", "values": {"A": 0, "B": 1}}, "A", "nobody_left"),
        ({"mode": "percent", "values": {"A": 0, "B": 10000}}, "A", "nobody_left"),
        ({"mode": "exact", "values": {"B": 1000}}, "A", "nobody_left"),
    ],
)
def test_a_rule_pauses_when_nobody_is_left(split, active, reason):
    assert template_for({**TEMPLATE, "split": split}, active) == reason


@pytest.mark.parametrize(
    ("split", "expected"),
    [
        ({"mode": "equal", "members": ["C", "A", "B"]}, {"mode": "equal", "members": ["C", "X", "B"]}),
        ({"mode": "shares", "values": {"A": 2, "B": 1}}, {"mode": "shares", "values": {"X": 2, "B": 1}}),
        ({"mode": "exact", "values": {"B": 1000}}, {"mode": "exact", "values": {"B": 1000}}),
        (
            {"mode": "items", "members": ["B", "A"], "items": [{"name": "Tea", "price": 5, "units": {"A": 2, "B": 1}}]},
            {"mode": "items", "members": ["B", "X"], "items": [{"name": "Tea", "price": 5, "units": {"X": 2, "B": 1}}]},
        ),
    ],
)
def test_somebody_changes_the_spot(split, expected):
    template: Template = {**TEMPLATE, "payers": {"A": 400, "B": 600}, "split": split}
    renamed = template_renamed(template, "A", "X")
    assert renamed == {**template, "payers": {"X": 400, "B": 600}, "split": expected}
    assert "A" not in named_in(renamed)


@pytest.mark.parametrize("split", [{"mode": "shares", "values": {"B": 1, "C": 0}}])
def test_everybody_a_template_names(split):
    assert named_in({**TEMPLATE, "payers": {"A": 1000}, "split": split}) == {"A", "B", "C"}
