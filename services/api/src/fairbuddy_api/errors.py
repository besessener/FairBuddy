"""Everything the API refuses, with one table of codes."""

from enum import StrEnum
from typing import TYPE_CHECKING, Any

from fairbuddy_api.domain.problems import Code, Problem

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Sequence


class Refusal(StrEnum):
    """Why a request fails. Mirrors ApiErrorCode in client.ts."""

    BAD_JSON = "bad_json"
    UNAUTHORIZED = "unauthorized"
    OWNER_ONLY = "owner_only"
    NOT_YOURS = "not_yours"
    NOT_OWING = "not_owing"
    NOT_OPENED = "not_opened"
    NOT_FOUND = "not_found"
    INVITE_INVALID = "invite_invalid"
    VERSION_CONFLICT = "version_conflict"
    ENTRY_DELETED = "entry_deleted"
    ID_TAKEN = "id_taken"
    PROFILE_REQUIRED = "profile_required"
    SPOT_TAKEN = "spot_taken"
    SPOT_IN_USE = "spot_in_use"
    ALREADY_MEMBER = "already_member"
    CURRENCY_LOCKED = "currency_locked"
    LIMIT_REACHED = "limit_reached"
    IMAGE_MISSING = "image_missing"
    ACCOUNT_DELETED = "account_deleted"
    TOO_LARGE = "too_large"
    INVALID = "invalid"
    TOO_MANY = "too_many"
    INTERNAL = "internal"
    BUSY = "busy"


# Status and an explanation for developers. The interface has its own words for each code.
_ANSWERS = {
    Refusal.BAD_JSON: (400, "The body is not valid JSON."),
    Refusal.UNAUTHORIZED: (401, "Sign in first."),
    Refusal.OWNER_ONLY: (403, "Only the owner of the group may do this."),
    Refusal.NOT_YOURS: (403, "This belongs to somebody else."),
    Refusal.NOT_OWING: (403, "You do not owe this person anything."),
    Refusal.NOT_OPENED: (403, "This person has not opened the group yet."),
    Refusal.NOT_FOUND: (404, "There is nothing here, or it is not yours to see."),
    Refusal.INVITE_INVALID: (404, "This invitation does not exist or is no longer valid."),
    Refusal.VERSION_CONFLICT: (409, "Somebody changed this in the meantime. See current."),
    Refusal.ENTRY_DELETED: (409, "This entry has been deleted. See current."),
    Refusal.ID_TAKEN: (409, "This id is already in use."),
    Refusal.PROFILE_REQUIRED: (409, "Create a profile first."),
    Refusal.SPOT_TAKEN: (409, "This spot already has an account."),
    Refusal.SPOT_IN_USE: (409, "Entries still need this spot."),
    Refusal.ALREADY_MEMBER: (409, "This person is already in the group."),
    Refusal.CURRENCY_LOCKED: (409, "The currency is fixed as long as there are entries or rules."),
    Refusal.LIMIT_REACHED: (409, "There is no room for more. See fields."),
    Refusal.IMAGE_MISSING: (409, "This image has not been uploaded."),
    Refusal.ACCOUNT_DELETED: (410, "This account has been deleted."),
    Refusal.TOO_LARGE: (413, "The body is too large."),
    Refusal.INVALID: (422, "Some fields are not valid. See fields."),
    Refusal.TOO_MANY: (429, "Enough people have asked today. Try again tomorrow."),
    Refusal.INTERNAL: (500, "Something went wrong on our side."),
    Refusal.BUSY: (503, "Too much is going on. Try again in a moment."),
}


class ApiError(Exception):
    """An answer that is not a success. See ApiErrorBody in client.ts."""

    def __init__(self, code: Refusal, fields: Sequence[Problem] = (), current: dict[str, Any] | None = None) -> None:
        """Look up the status; current is the stored thing for conflicts."""
        super().__init__(code)
        self.code = code
        self.status, self.message = _ANSWERS[code]
        self.fields = fields
        self.current = current

    def body(self) -> dict[str, Any]:
        """Return what is sent. It names fields, never their values."""
        return {
            "error": {
                "code": self.code,
                "message": self.message,
                "fields": [{"path": path, "code": code} for path, code in self.fields],
                "current": self.current,
            },
        }


def check(problems: Sequence[Problem]) -> None:
    """Refuse the request when there are problems."""
    if problems:
        raise ApiError(Refusal.INVALID, problems)


def limit_reached(what: Code, path: str = "") -> ApiError:
    """Return the error for a full group, account or list, or for the account of the person at the path."""
    return ApiError(Refusal.LIMIT_REACHED, [Problem(path, what)])
