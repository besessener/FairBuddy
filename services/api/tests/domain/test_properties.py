"""What must hold for every input, checked against slow and obvious implementations."""

from datetime import date, timedelta
from fractions import Fraction
from itertools import combinations

from fairbuddy_api.domain.currencies import EXPONENTS, convert
from fairbuddy_api.domain.entry import effect
from fairbuddy_api.domain.ids import B32, is_id
from fairbuddy_api.domain.schedule import Template, next_due, occurrence, occurrence_id, template_for
from fairbuddy_api.domain.split import allocate, split_code, split_members, split_weights
from fairbuddy_api.domain.transfers import transfers
from hypothesis import given, settings
from hypothesis import strategies as st

ALWAYS_THE_SAME = settings(derandomize=True, database=None, deadline=None, max_examples=60)

amounts = st.integers(1, 100_000_000_000)
members = st.lists(st.sampled_from("ABCDEFGH"), min_size=1, unique=True)
entry_ids = st.text(B32, min_size=2, max_size=2).map(lambda end: "01JGENTRY000000000000000" + end)
days = st.dates(date(2000, 1, 1), date(2100, 12, 31))
intervals = st.sampled_from(["week", "month", "year"])


@st.composite
def parts(draw, total):
    """Give each of a few members a part of total, 0 included."""
    people = draw(members)
    cuts = sorted(draw(st.lists(st.integers(0, total), min_size=len(people) - 1, max_size=len(people) - 1)))
    return {i: high - low for i, low, high in zip(people, [0, *cuts], [*cuts, total], strict=True)}


@st.composite
def splits(draw, amount):
    mode = draw(st.sampled_from(["equal", "shares", "percent", "exact", "items"]))
    if mode == "percent":
        return {"mode": mode, "values": draw(parts(10_000))}
    if mode == "exact":
        return {"mode": mode, "values": draw(parts(amount))}
    people = draw(members)
    if mode == "equal":
        return {"mode": mode, "members": people}
    if mode == "shares":
        return {"mode": mode, "values": {i: draw(st.integers(0, 99)) for i in people} | {people[0]: 1}}
    units = st.dictionaries(st.sampled_from(people), st.integers(1, 99))
    lines = st.fixed_dictionaries({"name": st.just("Dish"), "price": st.integers(0, 10**11), "units": units})
    first = {"name": "Bread", "price": 1, "units": {}}
    return {"mode": mode, "members": people, "items": [first, *draw(st.lists(lines, max_size=5))]}


@st.composite
def entries(draw):
    amount = draw(amounts)
    return {
        "id": draw(entry_ids),
        "kind": draw(st.sampled_from(["expense", "refund", "payment"])),
        "amount": amount,
        "baseAmount": draw(amounts),
        "payers": {i: value for i, value in draw(parts(amount)).items() if value},
        "split": draw(splits(amount)),
    }


@st.composite
def balances(draw, most):
    values = draw(st.lists(st.integers(-9, 9), max_size=most - 1))
    return dict(zip("ABCDEFGHIJKLMNO", [*values, -sum(values)], strict=False))


def hand_out(total, weights, turn):
    """Deal the odd units one by one around the table, starting at turn."""
    ring = sorted(i for i in weights if weights[i])
    ring = ring[turn % len(ring) :] + ring[: turn % len(ring)]
    exact = {i: Fraction(total * weights[i], sum(weights.values())) for i in weights}
    out = {i: int(exact[i]) for i in weights}
    while sum(out.values()) < total:
        lucky = max(ring, key=lambda i: exact[i] - out[i])
        ring.remove(lucky)
        out[lucky] += 1
    return out


def fewest_payments(values):
    """Try every way to divide the open balances into groups that settle among themselves."""
    values = [value for value in values if value]
    if not values:
        return 0
    rest = values[1:]
    return min(
        size + fewest_payments([value for k, value in enumerate(rest) if k not in picked])
        for size in range(len(values))
        for picked in combinations(range(len(rest)), size)
        if values[0] + sum(rest[k] for k in picked) == 0
    )


@ALWAYS_THE_SAME
@given(st.data(), amounts, amounts, st.integers(0, 1023))
def test_shares_add_up_and_the_odd_units_go_around(data, amount, base_amount, turn):
    split = data.draw(splits(amount))
    weights = split_weights(split)
    shares = allocate(base_amount, weights, turn)
    assert split_code(split, amount) is None
    assert sum(shares.values()) == base_amount
    assert shares == hand_out(base_amount, weights, turn)
    assert shares.keys() == set(split_members(split))
    assert allocate(base_amount, dict(reversed(weights.items())), turn) == shares


@ALWAYS_THE_SAME
@given(st.integers(0, 1000), st.integers(1, 8))
def test_the_extra_cent_visits_everybody_once_per_round(turn, count):
    people = dict.fromkeys("ABCDEFGH"[:count], 1)
    lucky = [i for k in range(count) for i, share in allocate(1, people, turn + k).items() if share]
    assert sorted(lucky) == list(people)


@ALWAYS_THE_SAME
@given(st.lists(entries(), max_size=8))
def test_balances_always_add_up_to_zero(group):
    effects = [effect(entry) for entry in group]
    total = 0
    for entry, done in zip(group, effects, strict=True):
        assert sum(done["paid"].values()) == sum(done["shares"].values()) == entry["baseAmount"]
        assert min(*done["paid"].values(), *done["shares"].values(), 0) == 0
        assert 0 not in done["deltas"].values()
        total += sum(done["deltas"].values())
    assert total == 0


@ALWAYS_THE_SAME
@given(entries())
def test_money_back_cancels_the_same_expense(entry):
    expense = effect({**entry, "kind": "expense"})["deltas"]
    refund = effect({**entry, "kind": "refund"})["deltas"]
    assert refund == {i: -delta for i, delta in expense.items()}


@ALWAYS_THE_SAME
@given(balances(15))
def test_transfers_settle_everything(group):
    result = transfers(group)
    left = dict(group)
    for payer, to, amount in result:
        assert amount > 0
        left[payer] += amount
        left[to] -= amount
    assert not any(left.values())
    assert len(result) <= max(sum(1 for value in group.values() if value) - 1, 0)
    assert result == sorted(result, key=lambda t: (-t.amount, t.payer, t.to))
    assert transfers(dict(reversed(group.items()))) == result


def test_transfers_end_when_balances_do_not_add_up():
    assert transfers({"A": 5, "B": 3}) == []
    assert transfers({"A": 5, "B": -3}) == [("B", "A", 3)]
    assert transfers({chr(65 + i): i + 1 for i in range(14)}) == []


@settings(ALWAYS_THE_SAME, max_examples=200)
@given(balances(7))
def test_transfers_are_the_fewest_possible(group):
    assert len(transfers(group)) == fewest_payments(list(group.values()))


@ALWAYS_THE_SAME
@given(
    amounts,
    st.integers(1, 10**21).map(lambda units: f"{units // 10**12}.{units % 10**12:012}"),
    st.sampled_from(["EUR", "JPY", "KWD"]),
    st.sampled_from(["EUR", "JPY", "KWD"]),
)
def test_conversion_rounds_half_up(amount, rate, base, quote):
    exact = Fraction(amount, 10 ** EXPONENTS[base]) * Fraction(rate) * 10 ** EXPONENTS[quote]
    assert -Fraction(1, 2) < exact - convert(amount, rate, EXPONENTS[base], EXPONENTS[quote]) < Fraction(1, 2) or (
        convert(amount, rate, EXPONENTS[base], EXPONENTS[quote]) - exact == Fraction(1, 2)
    )


@ALWAYS_THE_SAME
@given(days, intervals, days)
def test_the_next_occurrence_is_the_first_one_in_time(start, every, not_before):
    due = next_due(start, every, None, not_before)
    assert due is not None
    assert due.day == occurrence(start, every, due.number) >= not_before
    assert due.number == 0 or occurrence(start, every, due.number - 1) < not_before


@ALWAYS_THE_SAME
@given(days, intervals, st.integers(0, 3000), entry_ids)
def test_occurrences_rise_and_have_their_own_ids(start, every, k, rule_id):
    this, after = occurrence(start, every, k), occurrence(start, every, k + 1)
    assert timedelta(days=7) <= after - this <= timedelta(days=366)
    if every != "week" and after.day != start.day:
        assert (after + timedelta(days=1)).day == 1
    ids = [occurrence_id(rule_id, k, this), occurrence_id(rule_id, k + 1, after)]
    assert all(map(is_id, ids))
    assert ids[0] < ids[1]


@ALWAYS_THE_SAME
@given(st.data(), amounts, members)
def test_a_rule_without_some_members_still_adds_up(data, amount, active):
    payers = {i: value for i, value in data.draw(parts(amount)).items() if value}
    split = data.draw(splits(amount))
    template: Template = {
        "title": "Rent",
        "note": "",
        "category": "home",
        "amount": amount,
        "payers": payers,
        "split": split,
    }
    result = template_for(template, active)
    if isinstance(result, str):
        gone = payers if result == "payer_left" else {i: w for i, w in split_weights(split).items() if w}
        assert split["mode"] == "items" or not gone.keys() & set(active)
        return
    assert sum(result["payers"].values()) == amount
    assert min(result["payers"].values()) >= 1
    assert result["payers"].keys() == payers.keys() & set(active)
    assert split_code(result["split"], amount) is None
    assert set(split_members(result["split"])) == set(split_members(split)) & set(active)
