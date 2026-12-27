"""The Lambda that Cognito asks before it creates an account: only with an invitation, and only while there is room.

Cognito passes the text of an exception on to the browser, so it never says more than these three words.
"""

from typing import TYPE_CHECKING, Any

from aws_lambda_powertools import Logger

from fairbuddy_api import accounts, codes
from fairbuddy_api.errors import ApiError, Refusal

if TYPE_CHECKING:  # pragma: no mutate
    from aws_lambda_powertools.utilities.typing import LambdaContext

logger = Logger()

_INVITE = "ACCESS_INVITE"
_FULL = "ACCESS_FULL"
_FAILED = "ACCESS_FAILED"


class RefusedError(Exception):
    """Somebody gets no account."""


@logger.inject_lambda_context
def lambda_handler(event: dict[str, Any], context: LambdaContext) -> dict[str, Any]:  # noqa: ARG001
    """Return the event to let somebody in. Whatever goes wrong keeps them out."""
    try:
        _check(event)
    except RefusedError:
        raise
    except Exception as error:
        logger.exception("gate_failed")
        raise RefusedError(_FAILED) from error
    return event


def _check(event: dict[str, Any]) -> None:
    source = event["triggerSource"]
    if source == "PreSignUp_AdminCreateUser":
        return  # The owner allows this one, and the API has looked for room.
    if source != "PreSignUp_SignUp":
        msg = f"Nobody signs up by {source}"
        raise ValueError(msg)
    _require_invite((event["request"].get("clientMetadata") or {}).get("invite", ""))
    if accounts.is_full_or_warn(event["userPoolId"]):
        raise RefusedError(_FULL)


def _require_invite(code: str) -> None:
    try:
        codes.open_invite(code)
    except ApiError as error:
        if error.code is Refusal.INVITE_INVALID:
            raise RefusedError(_INVITE) from None
        raise
