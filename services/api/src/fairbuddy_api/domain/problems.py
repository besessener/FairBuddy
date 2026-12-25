"""How the domain reports what is wrong with a value."""

from enum import StrEnum
from typing import NamedTuple


class Code(StrEnum):
    """What is wrong with a field. Mirrors FieldCode in client.ts."""

    REQUIRED = "required"
    UNKNOWN_FIELD = "unknown_field"
    TYPE = "type"
    RANGE = "range"
    LENGTH = "length"
    CHARACTERS = "characters"
    FORMAT = "format"
    UNKNOWN_MEMBER = "unknown_member"
    ARCHIVED_MEMBER = "archived_member"
    PAYER_SUM = "payer_sum"
    EXACT_SUM = "exact_sum"
    PERCENT_SUM = "percent_sum"
    WEIGHT_SUM = "weight_sum"
    ITEM_SUM = "item_sum"
    CONVERSION_MISMATCH = "conversion_mismatch"
    PAYMENT_SHAPE = "payment_shape"
    KNOWN_PERSON = "known_person"
    IBAN_CHECKSUM = "iban_checksum"
    IBAN_LENGTH = "iban_length"
    IBAN_COUNTRY = "iban_country"
    BIC_REQUIRED = "bic_required"
    GROUPS = "groups"
    MEMBERS = "members"
    ENTRIES = "entries"
    RULES = "rules"


class Problem(NamedTuple):
    """A field and what is wrong with it. Never holds the value."""

    path: str
    code: Code


class InvalidValueError(ValueError):
    """A single text that is not acceptable. The caller knows its path."""

    def __init__(self, code: Code) -> None:
        """Keep the code."""
        super().__init__(code)
        self.code = code
