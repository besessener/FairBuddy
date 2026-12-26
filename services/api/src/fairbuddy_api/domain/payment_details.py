"""Rules for the PayPal name, the bank account and the free text under "Getting paid"."""

import re
import unicodedata
from typing import Literal

from fairbuddy_api.domain.problems import Code, InvalidValueError
from fairbuddy_api.domain.text import WHITE_SPACE, check_length, is_one_line, trim

type DetailField = Literal["handle", "iban", "bic", "accountName", "other"]

ACCOUNT_NAME = 70
OTHER = 60

_HANDLE = re.compile(r"[A-Za-z0-9]{1,20}")
_IBAN = re.compile(r"[A-Z]{2}[0-9]{2}[A-Z0-9]+")
_BIC = re.compile(r"[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?")
_NAME = re.compile(r"[A-Za-z0-9\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f\u1e00-\u1eff /?:().,'+&-]*")
_SPACES = re.compile(f"[{WHITE_SPACE}]+")
_IBAN_SEPARATORS = re.compile(f"[{WHITE_SPACE}-]")
_LINK = re.compile(r"://|www\.", re.IGNORECASE)

_IBAN_LENGTHS = {
    code: length
    for length, codes in {
        15: "NO",
        16: "BE",
        18: "DK FI NL",
        19: "MK SI",
        20: "AT EE LT LU",
        21: "CH HR LI LV",
        22: "BG DE GB IE ME RS VA",
        23: "GI",
        24: "AD CZ ES MD RO SE SK",
        25: "PT",
        26: "IS",
        27: "FR GR IT MC SM",
        28: "AL CY HU PL",
        31: "MT",
    }.items()
    for code in codes.split()
}
_BIC_REQUIRED = {"AD", "AL", "CH", "GB", "GI", "MC", "MD", "ME", "MK", "RS", "SM", "VA"}


def _check_iban(text: str) -> str:
    iban = _IBAN_SEPARATORS.sub("", text).upper()
    if not _IBAN.fullmatch(iban):
        raise InvalidValueError(Code.CHARACTERS)
    length = _IBAN_LENGTHS.get(iban[:2])
    if length is None:
        raise InvalidValueError(Code.IBAN_COUNTRY)
    if len(iban) != length:
        raise InvalidValueError(Code.IBAN_LENGTH)
    if int("".join(str(int(char, 36)) for char in iban[4:] + iban[:4])) % 97 != 1:
        raise InvalidValueError(Code.IBAN_CHECKSUM)
    return iban


def _check_account_name(text: str) -> str:
    name = _SPACES.sub(" ", unicodedata.normalize("NFC", text)).strip(" ")
    if not _NAME.fullmatch(name):
        raise InvalidValueError(Code.CHARACTERS)
    check_length(name, ACCOUNT_NAME)
    return name


def _check_other(text: str) -> str:
    value = trim(text)
    if not is_one_line(value) or _LINK.search(value):
        raise InvalidValueError(Code.CHARACTERS)
    check_length(value, OTHER)
    return value


def check_detail(field: DetailField, text: str) -> str:
    """Return the normalised value, or raise InvalidValueError."""
    match field:
        case "iban":
            return _check_iban(text)
        case "accountName":
            return _check_account_name(text)
        case "other":
            return _check_other(text)
    if not (_HANDLE if field == "handle" else _BIC).fullmatch(text):
        raise InvalidValueError(Code.FORMAT)
    return text


def needs_bic(iban: str) -> bool:
    """Tell whether transfers to this account need a BIC, because it is outside the EEA."""
    return iban[:2] in _BIC_REQUIRED
