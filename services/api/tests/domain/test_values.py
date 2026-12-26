"""Limits and value rules that the vectors do not reach."""

import contextlib
import time
from functools import partial

import pytest
from fairbuddy_api.domain import limits
from fairbuddy_api.domain.payment_details import check_detail, needs_bic
from fairbuddy_api.domain.problems import InvalidValueError
from fairbuddy_api.domain.text import WHITE_SPACE, check_text

SECONDS = 2
IBAN_LENGTHS = {
    "AD": 24,
    "AL": 28,
    "AT": 20,
    "BE": 16,
    "BG": 22,
    "CH": 21,
    "CY": 28,
    "CZ": 24,
    "DE": 22,
    "DK": 18,
    "EE": 20,
    "ES": 24,
    "FI": 18,
    "FR": 27,
    "GB": 22,
    "GI": 23,
    "GR": 27,
    "HR": 21,
    "HU": 28,
    "IE": 22,
    "IS": 26,
    "IT": 27,
    "LI": 21,
    "LT": 20,
    "LU": 20,
    "LV": 21,
    "MC": 27,
    "MD": 24,
    "ME": 22,
    "MK": 19,
    "MT": 31,
    "NL": 18,
    "NO": 15,
    "PL": 28,
    "PT": 25,
    "RO": 24,
    "RS": 22,
    "SE": 24,
    "SI": 19,
    "SK": 24,
    "SM": 27,
    "VA": 22,
}


def make_iban(country, length):
    account = "0" * (length - 4)
    digits = "".join(str(int(char, 36)) for char in f"{account}{country}00")
    return f"{country}{98 - int(digits) % 97:02}{account}"


@pytest.mark.parametrize(("country", "length"), IBAN_LENGTHS.items())
def test_every_country_has_its_iban_length(country, length):
    iban = make_iban(country, length)
    assert check_detail("iban", iban) == iban
    with pytest.raises(InvalidValueError, match="iban_length"):
        check_detail("iban", iban + "0")


def test_accounts_outside_the_eea_need_a_bic():
    outside = {country for country in IBAN_LENGTHS if needs_bic(f"{country}00")}
    assert outside == {"AD", "AL", "CH", "GB", "GI", "MC", "MD", "ME", "MK", "RS", "SM", "VA"}


@pytest.mark.parametrize("field", ["title", "emoji", "note"])
def test_half_a_surrogate_pair_is_refused(field):
    with pytest.raises(InvalidValueError, match="characters"):
        check_text(field, "a\ud83c")


def test_limits_are_those_of_the_contract():
    assert {name: value for name, value in vars(limits).items() if isinstance(value, int)} == {
        "GROUP_NAME": 60,
        "NAME": 40,
        "TITLE": 80,
        "ITEM_NAME": 80,
        "NOTE": 500,
        "EMOJI": 16,
        "AMOUNT": 100000000000,
        "ITEMS": 60,
        "UNITS": 99,
        "SHARE": 99,
        "PERCENT": 10000,
        "PAYERS": 50,
        "ACTIVE_MEMBERS": 50,
        "SPOTS": 100,
        "ENTRIES": 5000,
        "RULES": 50,
        "GROUPS": 100,
        "HIDDEN": 500,
        "HIDDEN_KEY": 80,
        "IMPORT_BATCH": 50,
        "IMAGE_BYTES": 1048576,
        "FACE_BYTES": 65536,
        "FACE_SIDE": 256,
        "FACES": 100,
        "DAYS_AHEAD": 366,
        "DAYS_BACK": 366,
    }
    assert " ".join(limits.CATEGORIES) == (
        "food groceries transport lodging activities shopping home health gifts other"
    )
    assert " ".join(limits.COLORS) == "marigold coral rose lilac sky mint lime sand"


@pytest.mark.parametrize("text", ["a" + " " * 200_000 + "b", " " * 200_000 + "a\n", "\u200b" * 200_000])
def test_long_texts_are_refused_at_once(text):
    """The time for this must not grow with the square of the length: this one would take minutes."""
    end = time.perf_counter() + SECONDS
    for check in (partial(check_text, "name"), partial(check_detail, "other"), partial(check_detail, "accountName")):
        with contextlib.suppress(InvalidValueError):
            check(text)
    assert time.perf_counter() < end


def test_white_space_is_what_it_is_in_javascript():
    names = [f"{code:04x}" for code in range(0x10000) if chr(code) in WHITE_SPACE]
    expected = "0009 000a 000b 000c 000d 0020 00a0 1680 2028 2029 202f 205f 3000 feff"
    assert names == sorted([*expected.split(), *(f"20{k:02x}" for k in range(11))])
