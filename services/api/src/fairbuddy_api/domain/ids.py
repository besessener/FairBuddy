"""ULIDs, and the ids and numbers derived from them."""

import hashlib
import re
import secrets

B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
_ID = re.compile(r"[0-7][0-9A-HJKMNP-TV-Z]{25}")


def is_id(text: str) -> bool:
    """Tell whether text is an upper case ULID."""
    return _ID.fullmatch(text) is not None


def encode_time(ms: int) -> str:
    """Return the first ten characters of a ULID made ms after 1970."""
    return "".join(B32[ms >> shift & 31] for shift in range(45, -1, -5))


def new_id(ms: int) -> str:
    """Make a ULID for the time ms after 1970."""
    return encode_time(ms) + "".join(secrets.choice(B32) for _ in range(16))


def seed(ulid: str) -> int:
    """Value of the last two characters, 0 to 1023. It decides who gets the odd cent."""
    return B32.index(ulid[-2]) * 32 + B32.index(ulid[-1])


def person_id(viewer: str, person: str) -> str:
    """Return the id under which one account sees another. It differs for every viewer."""
    return hashlib.sha256(f"{viewer}:{person}".encode()).hexdigest()[:16]
