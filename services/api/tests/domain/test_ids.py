"""ULIDs, and the ids and numbers derived from them."""

import hashlib

import pytest
from fairbuddy_api.domain.ids import encode_time, is_id, new_id, person_id, seed


@pytest.mark.parametrize("text", ["01JGENTRY00000000000000001", "7ZZZZZZZZZZZZZZZZZZZZZZZZZ"])
def test_ulids_are_ids(text):
    assert is_id(text)


@pytest.mark.parametrize(
    "text",
    [
        "",
        "01JGENTRY0000000000000000",
        "01JGENTRY000000000000000011",
        "81JGENTRY00000000000000001",
        "01jgentry00000000000000001",
        "01JGENTRY00000000000000001\n",
        *(f"01JGENTRY0000000000000000{letter}" for letter in "ILOU#"),
    ],
)
def test_everything_else_is_no_id(text):
    assert not is_id(text)


def test_new_ids_are_valid_random_and_sort_by_time():
    ids = [new_id(ms) for ms in (0, 31, 32, 1_782_864_000_000, 2**48 - 1)]
    assert all(map(is_id, ids))
    assert ids == sorted(ids)
    assert ids[0].startswith("0000000000")
    assert ids[1].startswith("000000000Z")
    assert ids[4].startswith("7ZZZZZZZZZ")
    assert new_id(0) != new_id(0)


def test_encoded_time():
    # The example of the ULID specification.
    assert encode_time(1_469_918_176_385) == "01ARYZ6S41"


@pytest.mark.parametrize(("end", "value"), [("00", 0), ("01", 1), ("10", 32), ("ZZ", 1023)])
def test_seed(end, value):
    assert seed("01JGENTRY000000000000000" + end) == value


def test_the_same_person_looks_different_to_every_viewer():
    assert person_id("ada", "mia") == hashlib.sha256(b"ada:mia").hexdigest()[:16]
    assert person_id("ben", "mia") != person_id("ada", "mia")
