"""The golden vectors that Python and TypeScript share."""

import json
from datetime import date
from pathlib import Path

import pytest
from fairbuddy_api.domain.currencies import EXPONENTS, convert
from fairbuddy_api.domain.entry import Group, effect, validate_entry
from fairbuddy_api.domain.ids import seed
from fairbuddy_api.domain.payment_details import check_detail
from fairbuddy_api.domain.problems import Code, InvalidValueError
from fairbuddy_api.domain.schedule import occurrence, occurrence_id
from fairbuddy_api.domain.split import allocate, split_code, split_weights
from fairbuddy_api.domain.text import check_text
from fairbuddy_api.domain.transfers import transfers

VECTORS = Path(__file__).parents[4] / "tests" / "vectors"
TODAY = date(2026, 6, 15)


def run_split(data):
    code = split_code(data["split"], data["amount"])
    if code:
        raise InvalidValueError(code)
    return allocate(data["baseAmount"], split_weights(data["split"]), seed(data["entryId"]))


def run_entry(data):
    group = Group(data["baseCurrency"], active=data["members"], archived=[])
    problems = validate_entry(data["entry"], group, None, TODAY)
    if problems:
        assert len({problem.code for problem in problems}) == 1
        raise InvalidValueError(problems[0].code)
    return effect(data["entry"])


def run_schedule(data):
    start = date.fromisoformat(data["start"])
    days = [occurrence(start, data["every"], k) for k in range(data["count"])]
    return [{"date": day.isoformat(), "id": occurrence_id(data["ruleId"], k, day)} for k, day in enumerate(days)]


RUN = {
    "split": run_split,
    "entry": run_entry,
    "convert": lambda data: convert(data["amount"], data["rate"], EXPONENTS[data["from"]], EXPONENTS[data["to"]]),
    "transfers": lambda data: [
        {"from": payer, "to": to, "amount": amount} for payer, to, amount in transfers(data["balances"])
    ],
    "schedule": run_schedule,
    "currencies": lambda _: EXPONENTS,
    "text": lambda data: check_text(data["field"], data["text"]),
    "paymentDetails": lambda data: check_detail(data["field"], data["text"]),
}


def cases():
    for name in RUN:
        file = json.loads((VECTORS / f"{name}.json").read_text())
        assert file.keys() == {"version", "function", "cases"}
        assert (file["version"], file["function"]) == (1, name)
        for case in file["cases"]:
            assert case.keys() in ({"name", "input", "output"}, {"name", "input", "error"})
            yield pytest.param(name, case, id=f"{name}: {case['name']}")


@pytest.mark.parametrize(("name", "case"), list(cases()))
def test_vector(name, case):
    if "error" in case:
        with pytest.raises(InvalidValueError) as caught:
            RUN[name](case["input"])
        assert caught.value.code == Code(case["error"])
    else:
        assert RUN[name](case["input"]) == case["output"]
