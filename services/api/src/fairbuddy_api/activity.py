"""What people did: lists of records, the history of an entry, and what changed since somebody looked."""

from itertools import islice
from typing import TYPE_CHECKING, Any

from fairbuddy_api import clock, store
from fairbuddy_api.domain.ids import encode_time
from fairbuddy_api.ledger import Group, load_group, time_of

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Iterable, Iterator, Mapping, Sequence

    from fairbuddy_api.schemas import ActivityQuery
    from fairbuddy_api.store import Item

# Two writers can commit in the other order than their ids say, and the index can lag behind.
_OVERLAP_MS = 10_000
_MOST_CHANGES = 100
_SHOWN = ("at", "type", "actor", "entry", "member", "rule", "changes", "count")
# Records from before these existed do without.
_SIDES = {"payer": None, "payee": None}


def changes(
    old: Mapping[str, object],
    new: Mapping[str, object],
    named: Sequence[str],
    unnamed: Sequence[str],
) -> list[dict[str, Any]]:
    """Return which fields differ, for some of them from what to what."""
    return [
        *({"field": key, "from": old[key], "to": new[key]} for key in named if old[key] != new[key]),
        *({"field": key, "from": None, "to": None} for key in unnamed if old[key] != new[key]),
    ]


def view(item: Item) -> dict[str, Any]:
    """Return Activity of client.ts."""
    data = item["data"]
    return {
        "id": store.id_of(item),
        "groupId": store.id_of_group(item),
        **{key: data[key] for key in _SHOWN},
        "entry": data["entry"] and {**_SIDES, **data["entry"]},
    }


def history(group_id: str, entry_id: str, limit: int) -> list[dict[str, Any]]:
    """Return the newest changes of an entry with what it was before."""
    records = store.query(f"ENTRY#{group_id}#{entry_id}", index=True, newest_first=True, page=limit)
    return [{**view(item), "before": item.get("before")} for item in islice(records, limit)]


def _page(records: Iterable[Item], limit: int) -> dict[str, Any]:
    """Return a page. One record more than the limit says that the list goes on."""
    items = [view(item) for item in islice(records, limit + 1)]
    return {"items": items[:limit], "next": items[limit - 1]["id"] if len(items) > limit else None}


def _records(group_id: str, wanted: ActivityQuery) -> Iterator[Item]:
    high = store.below(f"ACT#{wanted.before}") if wanted.before else "ACT#~"
    return store.query(f"GROUP#{group_id}", ("ACT#", high), newest_first=True, page=wanted.limit + 1)


def list_group_activity(group_id: str, user: str, wanted: ActivityQuery) -> dict[str, Any]:
    """Return a page of what happened in one group, newest first."""
    load_group(group_id, user)
    return _page(_records(group_id, wanted), wanted.limit)


def list_activity(groups: Iterable[Group], wanted: ActivityQuery) -> dict[str, Any]:
    """Return a page of what happened in all these groups, newest first.

    Reads group by group, the latest one first, and stops when the next one has nothing new enough for the page.
    """
    page: list[Item] = []
    for group in sorted(groups, key=lambda group: group.header["lastAct"], reverse=True):
        if len(page) > wanted.limit and group.header["lastAct"] < store.id_of(page[-1]):
            break
        page += islice(_records(group.id, wanted), wanted.limit + 1)
        page = sorted(page, key=store.id_of, reverse=True)[: wanted.limit + 1]
    return _page(page, wanted.limit)


def _recent(group_id: str, ms: int) -> list[Item] | None:
    """Return the records from this time on, or None when there are too many."""
    between = (f"ACT#{encode_time(ms)}", "ACT#~")
    records = store.query(f"GROUP#{group_id}", between, page=_MOST_CHANGES + 1)
    found = list(islice(records, _MOST_CHANGES + 1))
    return None if len(found) > _MOST_CHANGES else found


def _entries_of(group_id: str, records: list[Item]) -> dict[str, Item | None]:
    """Read the entries that these records are about as they are now."""
    ids = {i: None for item in records for i in item["data"].get("ids", [])}
    ids |= {item["data"]["entry"]["id"]: None for item in records if item["data"]["entry"]}
    return dict(zip(ids, store.batch_get([store.entry_key(group_id, i) for i in ids]), strict=True))


def changes_since(group_id: str, since: str) -> tuple[list[Item], list[str]] | None:
    """Return the live entries that changed and the ids of those that are gone. None: too much to tell."""
    records = _recent(group_id, max(0, time_of(since) - _OVERLAP_MS))
    known = {store.id_of(item) for item in records or ()}
    if records is None or since not in known:
        return None
    if any(item["data"]["type"] == "entries.imported" and store.id_of(item) != since for item in records):
        return None
    found = _entries_of(group_id, records)
    live = {i: item for i, item in found.items() if item and "deletedAt" not in item}
    return list(live.values()), [i for i in found if i not in live]


def fresh_entries(group: Group) -> list[Item]:
    """Return the entries written in the last seconds, which the index may not show yet."""
    start = clock.now_ms() - _OVERLAP_MS
    if time_of(group.header["lastAct"]) < start:
        return []
    return [item for item in _entries_of(group.id, _recent(group.id, start) or []).values() if item]
