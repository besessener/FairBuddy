"""The secret codes in links: those of invitations, and those with which the owner of the site lets somebody in."""

import re
import secrets
from typing import TYPE_CHECKING, Any

from fairbuddy_api import clock, store
from fairbuddy_api.errors import ApiError, Refusal

if TYPE_CHECKING:  # pragma: no mutate
    from fairbuddy_api.store import Item, Key

VALID_S = 30 * 86_400
_BYTES = 16
_CODE = re.compile("[A-Za-z0-9_-]{22}")


def new_code() -> str:
    """Return a code that nobody can guess."""
    return secrets.token_urlsafe(_BYTES)


def is_code(text: str) -> bool:
    """Tell whether a text looks like a code. Nothing else is worth a look into the table."""
    return _CODE.fullmatch(text) is not None


def is_valid(invite: dict[str, Any]) -> bool:
    """Tell whether an invitation has not expired."""
    return invite["expiresAt"] > clock.now()


def open_invite(code: str, *more: Key) -> tuple[Item, list[Item | None]]:
    """Return the group behind an invitation and more items. Unknown, expired and reset codes look the same."""
    pointer = store.get(store.invite_key(code)) if is_code(code) else None
    header, *items = store.batch_get([store.header_key(pointer["groupId"]), *more]) if pointer else (None,)
    invite = header["data"]["invite"] if header and "deletedAt" not in header else None
    if header is None or not invite or invite["code"] != code or not is_valid(invite):
        raise ApiError(Refusal.INVITE_INVALID)
    return header, items
