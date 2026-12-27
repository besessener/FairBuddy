"""The table: conditions and transactions. No other module knows about them; the keys are in docs/decisions.md.

An item is a dict with "pk", "sk", a few attributes that conditions and counters use, and "data" with the rest.
`add_item`, `update_item` and `delete_item` describe a write; `transact` runs one or several of them, all or none.
"""

import hashlib
import json
import os
import random
import time
from functools import wraps
from itertools import batched
from typing import TYPE_CHECKING, Any, NamedTuple

from fairbuddy_api import aws, clock
from fairbuddy_api.errors import ApiError, Refusal

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence

type Item = dict[str, Any]

KEEP_DAYS = 30
DUE = "DUE"

_TABLE = os.environ["TABLE_NAME"]
_TRIES = 6
_READS_OF_A_CHANGE = 3
_KEYS_PER_READ = 100
_ITEMS_PER_WRITE = 25
_FIRST = "!"
_LAST = "~"

client = aws.client("dynamodb")


class ChangedError(Exception):
    """A condition of a write no longer holds: something has changed since it was read."""


# ---------------------------------------------------------------- keys


class Key(NamedTuple):
    """The primary key of an item."""

    pk: str
    sk: str


def profile_key(user: str) -> Key:
    """Return the key of a profile."""
    return Key(f"USER#{user}", "PROFILE")


def payment_key(user: str) -> Key:
    """Return the key of somebody's payment details."""
    return Key(f"USER#{user}", "PAYMENT")


def link_key(user: str, group_id: str) -> Key:
    """Return the key of what one account keeps about a group."""
    return Key(f"USER#{user}", f"GROUP#{group_id}")


def header_key(group_id: str) -> Key:
    """Return the key of a group."""
    return Key(f"GROUP#{group_id}", "META")


def entry_key(group_id: str, entry_id: str) -> Key:
    """Return the key of an entry."""
    return Key(f"GROUP#{group_id}", f"EXP#{entry_id}")


def rule_key(group_id: str, rule_id: str) -> Key:
    """Return the key of a rule."""
    return Key(f"GROUP#{group_id}", f"RULE#{rule_id}")


def activity_key(group_id: str, activity_id: str) -> Key:
    """Return the key of an activity record."""
    return Key(f"GROUP#{group_id}", f"ACT#{activity_id}")


def invite_key(code: str) -> Key:
    """Return the key of an invitation."""
    return Key(f"INVITE#{code}", "META")


def request_key(code: str) -> Key:
    """Return the key of what somebody wrote who asks for an account."""
    return Key(f"ACCESS#{code}", "META")


def asked_key(address: str) -> Key:
    """Return the key that tells whether an address has asked for an account. The address itself is not in it."""
    return Key(f"ACCESS#{hashlib.sha256(address.encode()).hexdigest()[:32]}", "ASKED")


def mails_key(day: str) -> Key:
    """Return the key of the number of emails that strangers have caused on a day."""
    return Key(f"ACCESS#{day}", "MAILS")


def warned_key() -> Key:
    """Return the key that tells whether the owner knows that there is little room left."""
    return Key("ACCESS#WARNED", "META")


def new_item(key: Key, **attributes: Any) -> Item:  # noqa: ANN401
    """Return an item to be written."""
    return {"pk": key.pk, "sk": key.sk, **attributes}


def key_of(item: Item) -> Key:
    """Return the key of an item that was read."""
    return Key(item["pk"], item["sk"])


def id_of(item: Item) -> str:
    """Return the last part of the sort key."""
    return item["sk"].rpartition("#")[2]


def id_of_group(item: Item) -> str:
    """Return the group that an item belongs to."""
    return item["pk"].removeprefix("GROUP#")


def below(sk: str) -> str:
    """Return the highest sort key before this one, for keys of the same length."""
    return sk[:-1] + chr(ord(sk[-1]) - 1) + _LAST


def by_date(group_id: str, day: str, entry_id: str) -> Item:
    """Return the index keys of a live entry."""
    return {"gsi1pk": f"GROUP#{group_id}", "gsi1sk": f"EXP#{day}#{entry_id}"}


def about_entry(group_id: str, entry_id: str, activity_id: str) -> Item:
    """Return the index keys of an activity record that belongs to the history of an entry.

    The group is part of it, because ids come from clients and two groups may use the same one.
    """
    return {"gsi1pk": f"ENTRY#{group_id}#{entry_id}", "gsi1sk": f"ACT#{activity_id}"}


def purge_after(days: int, what: str) -> Item:
    """Return the index keys of something deleted: the sweep removes it so many days from now."""
    return {"gsi1pk": DUE, "gsi1sk": f"{clock.day_in(days)}#{what}"}


def purge_day(item: Item) -> str:
    """Return the last day on which something deleted can come back."""
    return item["gsi1sk"].partition("#")[0]


# ---------------------------------------------------------------- items to DynamoDB and back


def _encode(value: object) -> dict[str, Any]:
    match value:
        case bool():
            return {"BOOL": value}
        case int():
            return {"N": str(value)}
        case dict():
            return {"S": json.dumps(value, ensure_ascii=False, separators=(",", ":"))}
    return {"S": value}


def _decode(attributes: Mapping[str, Mapping[str, Any]]) -> Item:
    item = {}
    for name, typed in attributes.items():
        ((kind, value),) = typed.items()
        if kind == "N":
            item[name] = int(value)
        else:
            item[name] = json.loads(value) if name in {"data", "before"} else value
    return item


def _key(key: Key) -> dict[str, Any]:
    return {"pk": {"S": key.pk}, "sk": {"S": key.sk}}


# ---------------------------------------------------------------- describing writes


class Action(NamedTuple):
    """One write of a transaction."""

    kind: str
    request: dict[str, Any]


class Below(NamedTuple):
    """A condition for a counter that others may move at the same time."""

    limit: int


class Ended(NamedTuple):
    """A condition for a time that is over or was never set. DynamoDB can take days to remove what is over."""

    now: int


class _Expressions:
    """Collects the names and values that expressions refer to."""

    def __init__(self) -> None:
        self._names: dict[str, str] = {}
        self._values: dict[str, dict[str, Any]] = {}

    def name(self, attribute: str) -> str:
        return self._names.setdefault(attribute, f"#{len(self._names)}")

    def value(self, value: object) -> str:
        placeholder = f":{len(self._values)}"
        self._values[placeholder] = _encode(value)
        return placeholder

    def condition(self, attribute: str, seen: object) -> str:
        name = self.name(attribute)
        if seen is None:
            return f"attribute_not_exists({name})"
        if isinstance(seen, Below):
            return f"{name} < {self.value(seen.limit)}"
        if isinstance(seen, Ended):
            return f"(attribute_not_exists({name}) OR {name} <= {self.value(seen.now)})"
        if seen == 0 and seen is not False:
            return f"(attribute_not_exists({name}) OR {name} = {self.value(0)})"
        return f"{name} = {self.value(seen)}"

    def conditions(self, seen: Mapping[str, object] | None) -> list[str]:
        return [self.condition(attribute, value) for attribute, value in (seen or {}).items()]

    def request(self, conditions: list[str]) -> dict[str, Any]:
        request: dict[str, Any] = {"TableName": _TABLE}
        if conditions:
            request["ConditionExpression"] = " AND ".join(conditions)
        if self._names:
            request["ExpressionAttributeNames"] = {name: attribute for attribute, name in self._names.items()}
        if self._values:
            request["ExpressionAttributeValues"] = self._values
        return request


def put_item(item: Item, seen: Mapping[str, object] | None = None) -> Action:
    """Write a whole item, whatever was there, if everything in `seen` still has that value (None: is missing)."""
    expressions = _Expressions()
    request = expressions.request(expressions.conditions(seen))
    return Action("Put", {**request, "Item": {name: _encode(v) for name, v in item.items() if v is not None}})


def add_item(item: Item) -> Action:
    """Write a new item. Fails when the key exists, so a repeated request never adds or overwrites anything."""
    return put_item(item, {"pk": None})


def update_item(
    key: Key,
    changes: Item,
    version: int | None = None,
    *,
    add: Mapping[str, int] | None = None,
    seen: Mapping[str, object] | None = None,
) -> Action:
    """Change some attributes of an item that exists; None removes one.

    With `version` it has to be the stored one, and it rises by 1: whoever read an older version cannot overwrite a
    newer one. `add` moves counters, which never conflict. `seen` names values that must not have changed.
    """
    expressions = _Expressions()
    counters = dict(add or {})
    conditions = ["attribute_exists(pk)"]
    if version is not None:
        counters["version"] = 1
        conditions.append(expressions.condition("version", version))
    conditions += expressions.conditions(seen)
    parts = {
        "SET": [f"{expressions.name(a)} = {expressions.value(v)}" for a, v in changes.items() if v is not None],
        "REMOVE": [expressions.name(a) for a, v in changes.items() if v is None],
        "ADD": [f"{expressions.name(a)} {expressions.value(n)}" for a, n in counters.items() if n],
    }
    update = " ".join(f"{verb} {', '.join(terms)}" for verb, terms in parts.items() if terms)
    return Action("Update", {**expressions.request(conditions), "Key": _key(key), "UpdateExpression": update})


def remove_item(key: Key, seen: Mapping[str, object] | None = None) -> Action:
    """Remove an item for good. It is fine if it is gone already, unless `seen` says otherwise."""
    expressions = _Expressions()
    return Action("Delete", {**expressions.request(expressions.conditions(seen)), "Key": _key(key)})


def delete_item(
    key: Key,
    version: int,
    changes: Item | None = None,
    seen: Mapping[str, object] | None = None,
) -> Action:
    """Delete an item of this version. An entry is only marked, and can come back until the sweep purges it."""
    if not key.sk.startswith("EXP#"):
        return remove_item(key, {"version": version})
    group_id, entry_id = key.pk.removeprefix("GROUP#"), key.sk.removeprefix("EXP#")
    marks = {"deletedAt": clock.now(), **purge_after(KEEP_DAYS, f"EXP#{group_id}#{entry_id}")}
    return update_item(key, {**marks, **(changes or {})}, version, seen={"deletedAt": None, **(seen or {})})


def check_item(key: Key, seen: Mapping[str, object]) -> Action:
    """Change nothing, but let the transaction fail when something is no longer as seen."""
    expressions = _Expressions()
    return Action("ConditionCheck", {**expressions.request(expressions.conditions(seen)), "Key": _key(key)})


# ---------------------------------------------------------------- talking to DynamoDB


def _wait(attempt: int) -> None:
    """Pause before a repetition, at random so that two rivals do not meet again."""
    if attempt:
        time.sleep(random.uniform(0.02, 0.2))  # noqa: S311


def transact(actions: Sequence[Action]) -> None:
    """Run all actions or none. Raises ChangedError when a condition does not hold."""
    items = [{action.kind: action.request} for action in actions]
    for attempt in range(_TRIES):
        _wait(attempt)
        try:
            client.transact_write_items(TransactItems=items)
        except client.exceptions.TransactionCanceledException as error:
            codes = {reason["Code"] for reason in error.response["CancellationReasons"]}
            if "ConditionalCheckFailed" in codes:
                raise ChangedError from error
            if not codes <= {"None", "TransactionConflict", "ThrottlingError", "ProvisionedThroughputExceeded"}:
                raise
        else:
            return
    raise ApiError(Refusal.BUSY)


def until_unchanged[**P, R](change: Callable[P, R]) -> Callable[P, R]:
    """Run a change again from its first read when something was changed under it, but not forever."""

    @wraps(change)
    def run(*args: P.args, **kwargs: P.kwargs) -> R:
        for _ in range(_READS_OF_A_CHANGE):
            try:
                return change(*args, **kwargs)
            except ChangedError:
                continue
        raise ApiError(Refusal.BUSY)

    return run


def get(key: Key) -> Item | None:
    """Read one item."""
    attributes = client.get_item(TableName=_TABLE, Key=_key(key), ConsistentRead=True).get("Item")
    return _decode(attributes) if attributes else None


def batch_get(keys: Sequence[Key], only: Sequence[str] = ()) -> list[Item | None]:
    """Read items in the order of their keys, or `only` some attributes of them; None stands for a missing one."""
    found: dict[Key, Item] = {}
    some = {"ProjectionExpression": ", ".join(only)} if only else {}
    for part in batched(dict.fromkeys(keys), _KEYS_PER_READ, strict=False):
        left: dict[str, Any] = {_TABLE: {"Keys": [_key(key) for key in part], "ConsistentRead": True, **some}}
        for attempt in range(_TRIES):
            _wait(attempt)
            answer = client.batch_get_item(RequestItems=left)
            items = map(_decode, answer["Responses"].get(_TABLE, []))
            found.update({key_of(item): item for item in items})
            left = answer.get("UnprocessedKeys", {})
            if not left:
                break
        else:
            raise ApiError(Refusal.BUSY)
    return [found.get(key) for key in keys]


class Part(NamedTuple):
    """What one request returns: as many items as were asked for, but at most 1 MB of them."""

    items: list[Item]
    goes_on: bool


def query_parts(
    pk: str,
    between: tuple[str, str] = (_FIRST, _LAST),
    *,
    index: bool = False,
    newest_first: bool = False,
    page: int | None = None,
) -> Iterator[Part]:
    """Read items by sort key, one request after the other as long as the caller takes more.

    The index may lag a moment.
    """
    prefix = "gsi1" if index else ""
    request: dict[str, Any] = {
        "TableName": _TABLE,
        "KeyConditionExpression": f"{prefix}pk = :pk AND {prefix}sk BETWEEN :low AND :high",
        "ExpressionAttributeValues": {":pk": {"S": pk}, ":low": {"S": between[0]}, ":high": {"S": between[1]}},
        "ScanIndexForward": not newest_first,
        **({"IndexName": prefix} if index else {"ConsistentRead": True}),
        **({"Limit": page} if page else {}),
    }
    while True:
        answer = client.query(**request)
        last = answer.get("LastEvaluatedKey")
        yield Part([_decode(attributes) for attributes in answer["Items"]], last is not None)
        if last is None:
            return
        request["ExclusiveStartKey"] = last


def query(pk: str, between: tuple[str, str] = (_FIRST, _LAST), **options: Any) -> Iterator[Item]:  # noqa: ANN401
    """Read items by sort key, with the options of `query_parts` and only as far as the caller takes them."""
    for part in query_parts(pk, between, **options):
        yield from part.items


def of_group(group_id: str, kind: str, **options: Any) -> Iterator[Item]:  # noqa: ANN401
    """Read all items of a kind in a group: EXP, RULE or ACT."""
    return query(f"GROUP#{group_id}", (f"{kind}#", f"{kind}#{_LAST}"), **options)


def remove_all(keys: Iterable[Key]) -> None:
    """Remove many items without conditions."""
    for part in batched(keys, _ITEMS_PER_WRITE, strict=False):
        left: dict[str, Any] = {_TABLE: [{"DeleteRequest": {"Key": _key(key)}} for key in part]}
        for attempt in range(_TRIES):
            _wait(attempt)
            left = client.batch_write_item(RequestItems=left).get("UnprocessedItems", {})
            if not left:
                break
        else:
            raise ApiError(Refusal.BUSY)
