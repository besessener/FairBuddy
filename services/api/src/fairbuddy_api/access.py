"""Asking for an account without an invitation: somebody asks, and the owner of the site may let them in."""

import os
from contextlib import suppress
from typing import TYPE_CHECKING, Any

from fairbuddy_api import accounts, aws, clock, codes, store
from fairbuddy_api.errors import ApiError, Refusal

if TYPE_CHECKING:  # pragma: no mutate
    from fairbuddy_api.schemas import AccessInput
    from fairbuddy_api.store import Item

# Strangers cause these emails, so there is an end to it.
_MAILS_PER_DAY = 20
_KEEP_COUNT_S = 2 * 86_400


def _require_limit() -> None:
    """Answer 404 where everybody may sign up: nobody has to ask."""
    if accounts.limit() is None:
        raise ApiError(Refusal.NOT_FOUND)


def _require_room() -> None:
    if accounts.is_full_or_warn(os.environ["USER_POOL_ID"]):
        raise ApiError(Refusal.LIMIT_REACHED)


def get_access() -> dict[str, Any]:
    """Return how somebody new gets in: by themselves (no limit), by asking, or not at all."""
    most = accounts.limit()
    return {"limit": most, "isFull": most is not None and accounts.is_full(os.environ["USER_POOL_ID"])}


# ---------------------------------------------------------------- asking


def ask(wanted: AccessInput) -> dict[str, Any]:
    """Pass a request on to the owner. The answer never tells whether the address has an account or has asked before."""
    _require_limit()
    _require_room()
    code = _remember(wanted)
    if code:
        try:
            accounts.tell_owner("Somebody asks for a FairBuddy account", _mail(wanted.email, code))
        except Exception:
            _forget(code, wanted.email)  # Otherwise asking again would do nothing for 30 days.
            raise
    return {}


@store.until_unchanged
def _remember(wanted: AccessInput) -> str | None:
    """Store a request, count its email and return its code. None: this address is waiting for an answer already."""
    now = clock.now_s()
    asked_key, mails_key = store.asked_key(wanted.email), store.mails_key(clock.today().isoformat())
    asked, mails = store.batch_get([asked_key, mails_key])
    # Before anything else, or the answer would tell a known address from a new one.
    if mails and mails["sent"] >= _MAILS_PER_DAY:
        raise ApiError(Refusal.TOO_MANY)
    if asked and asked["until"] > now:
        return None
    code, until = codes.new_code(), now + codes.VALID_S
    # Everybody shares this counter, so it does not matter how many others move it at the same moment.
    counted = (
        store.update_item(mails_key, {}, add={"sent": 1}, seen={"sent": store.Below(_MAILS_PER_DAY)})
        if mails
        else store.add_item(store.new_item(mails_key, until=now + _KEEP_COUNT_S, sent=1))
    )
    store.transact(
        [
            store.put_item(store.new_item(asked_key, until=until, code=code), {"code": asked and asked["code"]}),
            store.add_item(store.new_item(store.request_key(code), until=until, data=wanted.data())),
            counted,
        ],
    )
    return code


def _forget(code: str, email: str) -> None:
    store.remove_all([store.request_key(code), store.asked_key(email)])


def _mail(email: str, code: str) -> str:
    """Return the text for the owner. The name is only on the page: mail programs make a link of what looks like one."""
    return (
        "Somebody without an invitation would like to use FairBuddy.\n\n"
        f"Their email address: {email}\n\n"
        "To see their name and let them in, open this link:\n"
        f"{os.environ['SITE_URL']}/allow/#{code}\n\n"
        "You do not know them? Then do nothing. The link ends after 30 days.\n"
    )


# ---------------------------------------------------------------- the page of the owner


def _open(code: str) -> Item:
    """Return a request that still waits. DynamoDB can take days to remove one that is over."""
    _require_limit()
    request = store.get(store.request_key(code)) if codes.is_code(code) else None
    if request is None or request["until"] <= clock.now_s():
        raise ApiError(Refusal.INVITE_INVALID)
    return request


def get_request(code: str) -> dict[str, Any]:
    """Return who asks. This changes nothing: mail scanners open every link."""
    return _open(code)["data"]


def allow(code: str) -> dict[str, bool]:
    """Let somebody in, and tell whether an email with a start password is on its way to them.

    The request goes last, so the owner can repeat what broke off.
    """
    email = _open(code)["data"]["email"]
    is_sent = _send_start_password(email)
    _forget(code, email)
    return {"sent": is_sent}


def _send_start_password(email: str) -> bool:
    """Let Cognito send a start password, or return False when nobody needs one.

    First for somebody who has a place and has not used theirs, for example because an earlier tap broke off: that works
    on a full site, too. Only a new account needs room.
    """
    # Patient, and only once: Cognito calls the gate and sends the email before it answers.
    once = {"total_max_attempts": 1}
    cognito = aws.client("cognito-idp", os.environ["AUTH_URL"], read_timeout=6, retries=once)
    who = {"UserPoolId": os.environ["USER_POOL_ID"], "Username": email, "DesiredDeliveryMediums": ["EMAIL"]}
    try:
        cognito.admin_create_user(**who, MessageAction="RESEND")
    except cognito.exceptions.UnsupportedUserStateException:
        return False  # They have chosen a password themselves, even if they have not typed in the code yet.
    except cognito.exceptions.UserNotFoundException:
        _require_room()
        attributes = [{"Name": "email", "Value": email}, {"Name": "email_verified", "Value": "true"}]
        # If the account exists now, a second tap at the same moment has made it, and its email is on its way.
        with suppress(cognito.exceptions.UsernameExistsException):
            cognito.admin_create_user(**who, UserAttributes=attributes)
    return True
