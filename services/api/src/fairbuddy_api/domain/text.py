"""Normalising and checking the texts that people type."""

import re
import unicodedata
from typing import Literal

from fairbuddy_api.domain import limits
from fairbuddy_api.domain.problems import Code, InvalidValueError

type TextField = Literal["groupName", "name", "title", "itemName", "note", "emoji"]

# What String.trim and \s mean in JavaScript. str.strip and \s in Python differ from that.
WHITE_SPACE = "\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
_EDGES = re.compile(rf"\A[{WHITE_SPACE}]+|[{WHITE_SPACE}]+\Z")
# Control characters, line separators, direction overrides, and halves of surrogate pairs, which UTF-8 cannot hold.
_REFUSED = re.compile(r"[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]")

_LONGEST: dict[TextField, int] = {
    "groupName": limits.GROUP_NAME,
    "name": limits.NAME,
    "title": limits.TITLE,
    "itemName": limits.ITEM_NAME,
    "note": limits.NOTE,
    "emoji": limits.EMOJI,
}
_REQUIRED = {"groupName", "name", "emoji"}


def trim(text: str) -> str:
    """Normalise to NFC and remove white space at both ends."""
    return _EDGES.sub("", unicodedata.normalize("NFC", text))


def is_one_line(text: str) -> bool:
    """Tell whether text is free of line feeds and all other refused characters."""
    return _REFUSED.search(text) is None


def check_length(text: str, longest: int) -> None:
    """Refuse a text that is empty or has too many code points."""
    if not text:
        raise InvalidValueError(Code.REQUIRED)
    if len(text) > longest:
        raise InvalidValueError(Code.LENGTH)


def check_text(field: TextField, text: str) -> str:
    """Return the normalised text, or raise InvalidValueError."""
    value = trim(text)
    if not is_one_line(value.replace("\n", "") if field == "note" else value):
        raise InvalidValueError(Code.CHARACTERS)
    if value or field in _REQUIRED:
        check_length(value, _LONGEST[field])
    return value
