"""The browsers that somebody wants to be told in. Each is one item, which DynamoDB removes when `until` is over."""

import hashlib
import os
from typing import TYPE_CHECKING

from aws_lambda_powertools import Logger

from fairbuddy_api import clock, store
from fairbuddy_api.domain import push
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.errors import ApiError, Refusal, check

if TYPE_CHECKING:  # pragma: no mutate
    from fairbuddy_api.schemas import PushDevice
    from fairbuddy_api.store import Item, Key

logger = Logger(child=True)

_MOST = 10
# As long as a sign-in lasts. A browser that nobody could open any more must not go on showing amounts.
_LIFE_S = 90 * 86_400


def _device_key(user: str, endpoint: str) -> Key:
    return store.Key(f"PUSH#{user}", f"DEVICE#{hashlib.sha256(endpoint.encode()).hexdigest()[:32]}")


def _since_key(user: str) -> Key:
    return store.Key(f"PUSH#{user}", "SINCE")


def _now() -> int:
    return clock.now_ms() // 1000


def key_id(public_key: str) -> str:
    """Return a short name for the key that a browser has allowed to send."""
    return hashlib.sha256(public_key.encode()).hexdigest()[:16]


def of(user: str) -> list[Item]:
    """Return the browsers of an account."""
    return list(store.query(f"PUSH#{user}", ("DEVICE#", "DEVICE#~")))


def is_usable(device: Item, public_key: str) -> bool:
    """Tell whether the sign-in behind a browser can still last, and whether it takes messages signed with this key."""
    return device["until"] > _now() and device["data"]["key"] == key_id(public_key)


def remove(device: Item) -> None:
    """Forget one browser."""
    store.transact([store.remove_item(store.key_of(device))])


@store.until_unchanged
def save(user: str, signed_in: int, wanted: PushDevice) -> None:
    """Remember a browser. `signed_in` is when the session began, which counts for how long it is told anything."""
    host = push.host_of(wanted.endpoint)
    if not push.is_push_service(host):
        # Perhaps a browser that we do not know yet. The rest of the address is a secret.
        logger.warning("push_host_refused", host=host)
        check([Problem("endpoint", Code.FORMAT)])
    profile, since = store.batch_get([store.profile_key(user), _since_key(user)])
    if profile is None:
        raise ApiError(Refusal.PROFILE_REQUIRED)
    if "deleted" in profile:
        raise ApiError(Refusal.ACCOUNT_DELETED)
    if since and signed_in < since["data"]["since"]:
        raise ApiError(Refusal.UNAUTHORIZED)
    key = _device_key(user, wanted.endpoint)
    others = [device for device in of(user) if store.key_of(device) != key]
    others.sort(key=lambda device: device["data"]["savedAt"], reverse=True)
    data = {**wanted.data(), "key": key_id(os.environ["PUSH_PUBLIC_KEY"]), "savedAt": clock.now()}
    store.transact(
        [
            store.put_item(store.new_item(key, until=signed_in + _LIFE_S, data=data)),
            *(store.remove_item(store.key_of(device)) for device in others[_MOST - 1 :]),
            # Both can change at this moment, and then nothing would remove this browser any more.
            store.check_item(store.profile_key(user), {"deleted": None}),
            store.check_item(_since_key(user), {"data": since and since["data"]}),
        ],
    )


def forget(user: str) -> None:
    """Forget all browsers of an account, and refuse new ones from the sessions there are now.

    Their tokens still work for up to half an hour. When the last of these sessions is over, nobody needs the mark.
    """
    now = _now()
    mark = store.new_item(_since_key(user), until=now + _LIFE_S, data={"since": now})
    store.transact([store.put_item(mark)])
    store.remove_all([store.key_of(device) for device in of(user)])


def erase(user: str) -> None:
    """Leave nothing of an account that is deleted. The mark on its profile already refuses new browsers."""
    store.remove_all([store.key_of(item) for item in store.query(f"PUSH#{user}")])
