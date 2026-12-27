"""Work that no request waits for: purging what was deleted long enough ago, and repairing counters."""

from collections import Counter
from typing import TYPE_CHECKING, Any

from aws_lambda_powertools import Logger

from fairbuddy_api import clock, entries, images, members, store

if TYPE_CHECKING:  # pragma: no mutate
    from aws_lambda_powertools.utilities.typing import LambdaContext

    from fairbuddy_api.store import Item

logger = Logger(child=True)

_RESERVE_MS = 3000


def run(event: dict[str, Any], context: LambdaContext) -> dict[str, Any]:
    """Run the job that the event names."""
    if event["job"] == "sweep":
        return sweep(context)
    if event["job"] == "rebuild":
        return rebuild(event["groupId"])
    msg = "Unknown job"
    raise ValueError(msg)


def sweep(context: LambdaContext) -> dict[str, Any]:
    """Purge what nobody can bring back any more. What does not fit into the time waits for the next sweep."""
    purged = failed = 0
    for item in store.query(store.DUE, ("!", store.below(clock.today().isoformat())), index=True):
        if context.get_remaining_time_in_millis() < _RESERVE_MS:
            break
        try:
            _purge(item)
            purged += 1
        except store.ChangedError:
            continue  # It was brought back or purged a moment ago.
        except Exception:
            logger.exception("purge_failed", kind=item["gsi1sk"].split("#")[1])
            failed += 1
    return {"purged": purged, "failed": failed}


def _purge(found: Item) -> None:
    """Remove something that is still deleted, and with this purge date. The index may not know better yet."""
    seen = {name: found[name] for name in ("gsi1pk", "gsi1sk")}
    key = store.key_of(found)
    item = store.get(key)
    if item is None or item.get("gsi1sk") != found["gsi1sk"]:
        raise store.ChangedError
    if key.sk == "META":
        _purge_group(item, seen)
    elif key.sk.startswith("EXP#"):
        _purge_entry(item, seen)
    else:
        user = key.pk.removeprefix("USER#")
        # The deletion may have stopped halfway, and nobody can sign in to repeat it.
        for link in members.links_of(user):
            members.forget_account(user, link)
        # Once more: a photo that was set at the moment of the deletion can have arrived after it.
        images.delete_all(images.face_folder(user))
        store.transact([store.remove_item(key, seen)])


def _purge_entry(item: Item, seen: Item) -> None:
    """Remove an entry. Its people may go now, so the counters move in the same transaction: exactly once."""
    images.delete(store.id_of_group(item), item.get("imageId"))
    uses = {name: -count for name, count in entries.counters(item).items()}
    header_key = store.header_key(store.id_of_group(item))
    store.transact(
        [
            store.remove_item(store.key_of(item), seen),
            store.update_item(header_key, {}, add={**uses, "revision": 1}),
        ],
    )


def _purge_group(header: Item, seen: Item) -> None:
    """Remove a group with everything in it. The header goes last, so the next sweep can finish the work."""
    group_id = store.id_of_group(header)
    images.delete_all(group_id)
    settings = header["data"]
    users = [spot["user"] for spot in settings["members"].values() if spot["user"]]
    keys = [store.link_key(user, group_id) for user in users]
    if settings["invite"]:
        keys.append(store.invite_key(settings["invite"]["code"]))
    store.remove_all(keys)
    own_key = store.key_of(header)
    store.remove_all(store.key_of(item) for item in store.query(own_key.pk) if store.key_of(item) != own_key)
    store.transact([store.remove_item(own_key, seen)])


@store.until_unchanged
def rebuild(group_id: str) -> dict[str, Any]:
    """Compute the balances and counters of a group anew from all its entries. See docs/runbook.md."""
    header = store.get(store.header_key(group_id))
    if header is None:
        return {"found": False}
    counters: Counter[str] = Counter()
    for item in store.of_group(group_id, "EXP"):
        counters.update(entries.counters(item))
    names = [name for name in header if name.startswith(("bal#", "use#", "wait#")) or name == "entries"]
    stored = {name: header[name] for name in names}
    right = {name: counters[name] for name in {*stored, *counters, "entries"}}
    wrong = {name: value for name, value in right.items() if value != stored.get(name, 0)}
    if wrong:
        seen = {"revision": header["revision"]}
        store.transact([store.update_item(store.key_of(header), wrong, add={"revision": 1}, seen=seen)])
    return {"found": True, "corrected": len(wrong)}
