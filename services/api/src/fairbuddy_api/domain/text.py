"""Normalising and checking the texts that people type."""

import re
import unicodedata
from typing import Literal

from fairbuddy_api.domain import limits
from fairbuddy_api.domain.problems import Code, InvalidValueError

type TextField = Literal["groupName", "name", "title", "itemName", "note", "emoji"]

# What String.trim and \s mean in JavaScript. str.strip() and \s in Python differ from that.
WHITE_SPACE = (
    "\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a"
    "\u2028\u2029\u202f\u205f\u3000\ufeff"
)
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
_NAMES = {"groupName", "name"}
# Stricter than the standard, because it ends up in an email to somebody else: nothing in it may look like the path of a
# web address, nor like its beginning. After the @ comes what DNS allows.
_WORD = r"[A-Za-z0-9_%+'-]+"
_LABEL = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
_EMAIL = re.compile(rf"(?!(?i:www)\.){_WORD}(?:\.{_WORD})*@(?:{_LABEL}\.)+(?:[A-Za-z]{{2,63}}|(?i:xn--){_LABEL})")
# Cognito takes no longer name for a user.
_LONGEST_EMAIL = 128
# Letters and symbols that show nothing: the fillers of Hangul and the empty Braille cell.
_BLANK = "\u115f\u1160\u2800\u3164\uffa0"


def trim(text: str) -> str:
    """Normalise to NFC and remove white space at both ends."""
    return unicodedata.normalize("NFC", text).strip(WHITE_SPACE)


def is_one_line(text: str) -> bool:
    """Tell whether text is free of line feeds and all other refused characters."""
    return _REFUSED.search(text) is None


def _is_visible(text: str) -> bool:
    """Tell whether there is a letter, digit, symbol or punctuation mark to see."""
    return any(unicodedata.category(char)[0] in "LNSP" and char not in _BLANK for char in text)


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
    if field in _NAMES and not _is_visible(value):
        raise InvalidValueError(Code.REQUIRED)
    if value or field in _REQUIRED:
        check_length(value, _LONGEST[field])
    return value


def check_email(text: str) -> str:
    """Return an email address as it is compared, or raise InvalidValueError."""
    value = trim(text)
    check_length(value, _LONGEST_EMAIL)
    if not _EMAIL.fullmatch(value):
        raise InvalidValueError(Code.FORMAT)
    return value.lower()
