"""The second Lambda: it hears from the stream of the table what people did, and tells those whom it concerns.

First it reads. An error there lets Lambda repeat the whole batch, and nobody has been told anything yet. Then it sends.
From there on nothing may fail, or everybody would be told twice.
"""

import json
import os
from concurrent.futures import ThreadPoolExecutor, wait
from http import HTTPStatus
from http.client import HTTPException
from typing import TYPE_CHECKING, Any, NamedTuple

from aws_lambda_powertools import Logger
from botocore.exceptions import ClientError

from fairbuddy_api import devices, notices, store, webpush
from fairbuddy_api.domain import push

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Iterable

    from aws_lambda_powertools.utilities.typing import LambdaContext

    from fairbuddy_api.notices import Message
    from fairbuddy_api.store import Item, Key

logger = Logger()

_SITE_URL = os.environ["SITE_URL"]
# The role may read nothing else of `USER#`, where bank details are.
_LINK = ("pk", "sk", "seen", "archived", "muted")
_MOST_PER_PERSON = 3
_THREADS = 8
_RESERVE_MS = 5000
_SPARE_MS = 2000
_GONE = {HTTPStatus.NOT_FOUND, HTTPStatus.GONE}


class _Push(NamedTuple):
    message: Message
    device: Item


@logger.inject_lambda_context
def lambda_handler(event: dict[str, Any], context: LambdaContext) -> None:
    """Tell people about the activities in a batch of the stream."""
    _send(_read(_new_activities(event["Records"])), context)


# ---------------------------------------------------------------- reading


def _new_activities(records: Iterable[dict[str, Any]]) -> list[Key]:
    """Return the keys of new activity records, oldest first. The stream also tells of those that a purge removes."""
    keys = [record["dynamodb"]["Keys"] for record in records if record["eventName"] == "INSERT"]
    return sorted(store.Key(key["pk"]["S"], key["sk"]["S"]) for key in keys if key["sk"]["S"].startswith("ACT#"))


def _read(keys: list[Key]) -> list[_Push]:
    """Return which device gets which message, as things are at this moment."""
    records: dict[str, list[Item]] = {}
    for item in store.batch_get(keys):
        if item:
            records.setdefault(store.id_of_group(item), []).append(item)
    found: list[Message] = []
    for group_id, header in zip(records, store.batch_get([*map(store.header_key, records)]), strict=True):
        try:
            found += notices.messages(header, records[group_id]) if header else []
        except Exception as error:  # noqa: BLE001
            # One group that nobody can read must not cost all others their messages.
            logger.warning("push_failed", reason=type(error).__name__)
    links = store.batch_get([store.link_key(message.user, message.group_id) for message in found], only=_LINK)
    wanted: dict[str, list[Message]] = {}
    for message, link in zip(found, links, strict=True):
        if notices.is_wanted(message, link):
            wanted.setdefault(message.user, []).append(message)
    return [
        _Push(message, device)
        for user, messages in wanted.items()
        for device in devices.of(user)
        for message in sorted(messages, key=lambda message: message.newest)[-_MOST_PER_PERSON:]
    ]


# ---------------------------------------------------------------- sending


def _send(pushes: list[_Push], context: LambdaContext) -> None:
    seconds = max(0, context.get_remaining_time_in_millis() - _SPARE_MS) / 1000
    pool = ThreadPoolExecutor(_THREADS)
    sent = [pool.submit(_send_in_time, context, one) for one in pushes]
    # A push service that does not answer can take longer than a run may last: the timeout counts for every address of
    # the host and every step. So nobody waits for a thread; what is left of it ends with this container.
    done, late = wait(sent, timeout=seconds)
    pool.shutdown(wait=False, cancel_futures=True)
    if dropped := len(late) + [future.result() for future in done].count(False):
        logger.warning("push_dropped", count=dropped)


def _send_in_time(context: LambdaContext, one: _Push) -> bool:
    """Send a message, or return False when the time is nearly up. Being cut off would repeat the whole batch."""
    if context.get_remaining_time_in_millis() < _RESERVE_MS:
        return False
    try:
        if not _deliver(one):
            devices.remove(one.device)
    except Exception as error:  # noqa: BLE001
        # A push is a hint, and the activity list has everything. Losing one is better than sending others twice.
        logger.warning("push_failed", reason=_reason(error))
    return True


def _reason(error: Exception) -> str:
    """Name an error without its text, which can hold what people wrote. All errors of the table have one class."""
    return error.response["Error"]["Code"] if isinstance(error, ClientError) else type(error).__name__


def _deliver(one: _Push) -> bool:
    """Send a message once. Returns False when the browser does not take any more."""
    device = one.device["data"]
    if not devices.is_usable(one.device, webpush.PUBLIC_KEY):
        return False
    text = json.dumps(notices.payload(one.message, device["language"], _SITE_URL), ensure_ascii=False)
    try:
        status = webpush.send(device, text.encode())
    except webpush.UnusableError:
        return False
    except (OSError, HTTPException) as error:
        logger.warning("push_failed", host=push.host_of(device["endpoint"]), reason=type(error).__name__)
        return True
    if status >= HTTPStatus.MULTIPLE_CHOICES and status not in _GONE:
        logger.warning("push_failed", host=push.host_of(device["endpoint"]), status=status)
    return status not in _GONE
