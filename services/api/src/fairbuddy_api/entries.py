"""Expenses, money back and payments: reading, writing, deleting and bringing back."""

from collections import Counter
from typing import TYPE_CHECKING, Any, NamedTuple, cast

from fairbuddy_api import activity, clock, images, store
from fairbuddy_api.domain import limits
from fairbuddy_api.domain.entry import EntryInput, NewEntry, effect, named, same_entry, validate_entry
from fairbuddy_api.domain.entry import Group as EntryGroup
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.errors import ApiError, Refusal, check, limit_reached
from fairbuddy_api.ledger import Edit, Group, load, load_group

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Iterable, Mapping

    from fairbuddy_api.schemas import EntryQuery
    from fairbuddy_api.store import Item

_INPUT = sorted(EntryInput.__required_keys__)
_HISTORY = 50
_NAMED_CHANGES = ("title", "amount", "currency", "date", "category", "kind")
_OTHER_CHANGES = ("note", "payers", "split")


def _input(data: Item) -> EntryInput:
    """Return only what people enter."""
    return cast("EntryInput", {key: data[key] for key in _INPUT})


def _numbered(item: Item) -> NewEntry:
    return {**_input(item["data"]), "id": store.id_of(item)}


def view(item: Item) -> dict[str, Any]:
    """Return Entry of client.ts."""
    done = effect(_numbered(item))
    return {
        **item["data"],
        "id": store.id_of(item),
        "version": item["version"],
        "paid": done["paid"],
        "shares": done["shares"],
        "confirmed": item.get("confirmed"),
        "imageId": item.get("imageId"),
        "deletedAt": item.get("deletedAt"),
    }


def _result(item: Item, group: Group) -> dict[str, Any]:
    return {"entry": view(item), "balances": group.balances()}


def _with_payers(data: Mapping[str, Any]) -> dict[str, Any]:
    """Whoever pays alone still does when only the amount is another one."""
    payers = data["payers"]
    return {**data, "payers": payers if len(payers) > 1 else [*payers]}


def _about(item: Item, group: Group) -> dict[str, Any]:
    data = item["data"]
    payer = payee = None
    if data["kind"] == "payment":
        ((payer,), (payee,)) = data["payers"], _receivers(data)
    return {
        "id": store.id_of(item),
        **{key: data[key] for key in ("kind", "title", "category", "amount", "currency")},
        "payer": payer and group.actor(payer),
        "payee": payee and group.actor(payee),
    }


class Page(NamedTuple):
    """Entries, and where the list goes on."""

    items: list[Item]
    next: str | None

    def view(self) -> dict[str, Any]:
        """Return Page of client.ts."""
        return {"items": [view(item) for item in self.items], "next": self.next}


def _cursor(item: Item) -> str:
    return f"{item['data']['date']}_{store.id_of(item)}"


def _page(items: list[Item], limit: int, go_on: str | None = None) -> Page:
    """Return a page. One item more than the limit says that the list goes on."""
    if len(items) <= limit:
        return Page(items, go_on)
    return Page(items[:limit], _cursor(items[limit - 1]))


# ---------------------------------------------------------------- what a write does to the group


def _is_confirmed(entry: EntryInput, group: Group) -> bool | None:
    """Tell whether the receiver knows about a payment. It counts in any case."""
    if entry["kind"] != "payment":
        return None
    return all(i == group.me or group.members[i]["user"] is None for i in _receivers(entry))


def _receivers(entry: EntryInput) -> set[str]:
    return named(entry) - entry["payers"].keys()


def _waits_for(item: Item) -> set[str]:
    """Return who has to confirm a payment."""
    return _receivers(item["data"]) if item.get("confirmed") is False else set()


def counters(item: Item) -> Counter[str]:
    """Return what a stored entry adds to the counters of its group. A deleted one still needs its people."""
    found = Counter({f"use#{member_id}": 1 for member_id in named(item["data"])})
    if item.get("deletedAt") is None:
        found["entries"] = 1
        found.update({f"bal#{i}": delta for i, delta in effect(_numbered(item))["deltas"].items()})
        found.update({f"wait#{i}": 1 for i in _waits_for(item)})
    return found


def _count(edit: Edit, before: Item | None, after: Item) -> None:
    """Move the counters. Whoever is archived and owes or is owed again comes back."""
    if before:
        edit.add.subtract(counters(before))
    edit.add.update(counters(after))
    for member_id, spot in edit.members.items():
        if spot["archived"] and edit.add[f"bal#{member_id}"]:
            spot["archived"] = False
            edit.include(member_id)


def _check_new(entry: NewEntry, group: Group, prefix: str = "") -> None:
    """Check an entry, and that its amount was not worked out for a main currency that has changed since."""
    if entry.get("baseCurrency") not in {None, group.settings["currency"]}:
        raise ApiError(Refusal.CURRENCY_LOCKED)
    _check(entry, group, prefix=prefix)


def _check(entry: EntryInput, group: Group, stored: EntryInput | None = None, prefix: str = "") -> None:
    known = EntryGroup(group.settings["currency"], group.active(), group.archived())
    problems = validate_entry(entry, known, stored, clock.today())
    check([Problem(prefix + path, code) for path, code in problems])


def add(edit: Edit, entry: NewEntry, actor: dict[str, str] | None, rule_id: str | None = None) -> Item:
    """Put a new entry into a change. `actor` is None when a rule acts by itself."""
    group, at = edit.group, clock.now()
    item = store.new_item(
        store.entry_key(group.id, entry["id"]),
        **store.by_date(group.id, entry["date"], entry["id"]),
        version=1,
        confirmed=_is_confirmed(entry, group),
        data={
            **_input(cast("Item", entry)),
            "baseCurrency": group.settings["currency"],
            "ruleId": rule_id,
            "createdBy": actor,
            "createdAt": at,
            "updatedBy": None,
            "updatedAt": at,
        },
    )
    edit.actions.append(store.add_item(item))
    _count(edit, None, item)
    return item


def tell_created(edit: Edit, item: Item) -> None:
    """Record a new entry."""
    edit.tell("entry.created", item["data"]["createdBy"], entry=_about(item, edit.group))


def _leave_room(edit: Edit, count: int) -> None:
    """Refuse entries above the limit, also when others add some at the same moment."""
    if edit.group.header["entries"] + count > limits.ENTRIES:
        raise limit_reached(Code.ENTRIES)
    edit.seen["entries"] = store.Below(limits.ENTRIES - count + 1)


# ---------------------------------------------------------------- operations


def list_entries(group_id: str, user: str, wanted: EntryQuery) -> dict[str, Any]:
    """Return a page of live entries, newest date first."""
    load_group(group_id, user)
    return read_page(group_id, wanted).view()


def read_page(group_id: str, wanted: EntryQuery) -> Page:
    """Read live entries from the index. With large bills a page ends early, so that it never gets too big to send."""
    limit = wanted.limit
    low, high = f"EXP#{wanted.begin}", f"EXP#{wanted.end}~"
    if wanted.before:
        high = min(high, store.below(f"EXP#{wanted.before.replace('_', '#')}"))
    if high < low:
        return Page([], None)
    parts = store.query_parts(f"GROUP#{group_id}", (low, high), index=True, newest_first=True, page=limit + 1)
    items, goes_on = next(parts)
    return _page(items, limit, _cursor(items[-1]) if goes_on else None)


def correct_page(page: Page, fresh: Iterable[Item], limit: int) -> Page:
    """Add what was written a moment ago, which the index may not know yet, to the first page."""
    found = {store.id_of(item): item for item in page.items}
    end = page.items[-1]["gsi1sk"] if page.next else ""
    found |= {store.id_of(item): item for item in fresh}
    live = [item for item in found.values() if "deletedAt" not in item and item["gsi1sk"] >= end]
    return _page(sorted(live, key=lambda item: item["gsi1sk"], reverse=True), limit, page.next)


@store.until_unchanged
def create_entry(group_id: str, user: str, entry: NewEntry) -> tuple[dict[str, Any], bool]:
    """Add an entry. Returns the stored one and whether it is new."""
    group, (stored,) = load(group_id, user, store.entry_key(group_id, entry["id"]))
    if stored:
        return _result(stored, group), False
    _check_new(entry, group)
    edit = Edit(group)
    _leave_room(edit, 1)
    item = add(edit, entry, group.actor())
    tell_created(edit, item)
    return _result(item, edit.save()), True


@store.until_unchanged
def import_entries(group_id: str, user: str, entries: list[NewEntry]) -> dict[str, Any]:
    """Add up to 50 entries at once, leaving out those that are there already."""
    group, stored = load(group_id, user, *(store.entry_key(group_id, entry["id"]) for entry in entries))
    known = {store.id_of(item) for item in stored if item}
    edit = Edit(group)
    new: list[str] = []
    for index, entry in enumerate(entries):
        if entry["id"] in known:
            continue
        known.add(entry["id"])
        _check_new(entry, group, prefix=f"entries.{index}.")
        add(edit, entry, group.actor())
        new.append(entry["id"])
    if new:
        _leave_room(edit, len(new))
        edit.tell("entries.imported", group.actor(), count=len(new), ids=new)
        group = edit.save()
    return {"created": len(new), "skipped": len(entries) - len(new), "balances": group.balances()}


def _load_entry(group_id: str, user: str, entry_id: str) -> tuple[Group, Item]:
    group, (item,) = load(group_id, user, store.entry_key(group_id, entry_id))
    if item is None:
        raise ApiError(Refusal.NOT_FOUND)
    return group, item


def get_entry(group_id: str, user: str, entry_id: str) -> dict[str, Any]:
    """Return an entry, deleted or not, with its newest changes."""
    _, item = _load_entry(group_id, user, entry_id)
    return {"entry": view(item), "history": activity.history(group_id, entry_id, _HISTORY)}


def _load_live(group_id: str, user: str, entry_id: str) -> tuple[Group, Item]:
    group, item = _load_entry(group_id, user, entry_id)
    if "deletedAt" in item:
        raise ApiError(Refusal.ENTRY_DELETED, current=view(item))
    return group, item


def _require_version(item: Item, version: int) -> None:
    if item["version"] != version:
        raise ApiError(Refusal.VERSION_CONFLICT, current=view(item))


def _write(edit: Edit, item: Item, changes: Item, action: store.Action) -> dict[str, Any]:
    """Save a change of a stored entry and return how it looks now."""
    edit.actions.append(action)
    group = edit.save()
    return _result({**item, **changes}, group)


@store.until_unchanged
def update_entry(group_id: str, user: str, entry_id: str, update: EntryInput, version: int) -> dict[str, Any]:
    """Replace what people entered. A request that changes nothing succeeds with any version."""
    group, item = _load_live(group_id, user, entry_id)
    old = item["data"]
    if same_entry(old, update):
        return _result(item, group)
    _require_version(item, version)
    _check(update, group, _input(old))
    changes = {
        "confirmed": _is_confirmed(update, group),
        "data": {
            **old,
            **update,
            "baseCurrency": group.settings["currency"],
            "updatedBy": group.actor(),
            "updatedAt": clock.now(),
        },
        **store.by_date(group_id, update["date"], entry_id),
    }
    new = {**item, **changes}
    edit = Edit(group)
    _count(edit, item, new)
    edit.tell(
        "entry.updated",
        group.actor(),
        entry=_about(new, group),
        before=_input(old),
        changes=activity.changes(_with_payers(old), _with_payers(update), _NAMED_CHANGES, _OTHER_CHANGES),
    )
    # A confirmation does not raise the version, but it moves a counter.
    seen = {"confirmed": item.get("confirmed")}
    action = store.update_item(store.key_of(item), changes, version, seen=seen)
    return _write(edit, item, {**changes, "version": version + 1}, action)


def _touched(item: Item, group: Group) -> Item:
    return {**item["data"], "updatedBy": group.actor(), "updatedAt": clock.now()}


@store.until_unchanged
def delete_entry(group_id: str, user: str, entry_id: str, version: int) -> dict[str, Any]:
    """Take an entry out of the balances. It can come back for 30 days."""
    group, item = _load_entry(group_id, user, entry_id)
    if "deletedAt" in item:
        return _result(item, group)
    _require_version(item, version)
    edit = Edit(group)
    changes = {"deletedAt": clock.now(), "data": _touched(item, group)}
    _count(edit, item, {**item, **changes})
    edit.tell(
        "entry.deleted",
        group.actor(),
        entry=_about(item, group),
        before=_input(item["data"]),
        # The money did not arrive, and whoever paid has to know.
        changes=[{"field": "confirmed", "from": False, "to": None}] if group.me in _waits_for(item) else [],
    )
    seen = {"confirmed": item.get("confirmed")}
    action = store.delete_item(store.key_of(item), version, changes, seen)
    return _write(edit, item, {**changes, "version": version + 1}, action)


@store.until_unchanged
def restore_entry(group_id: str, user: str, entry_id: str) -> dict[str, Any]:
    """Bring a deleted entry back. Everybody it names is still there, because `use#` counts deleted entries."""
    group, item = _load_entry(group_id, user, entry_id)
    if "deletedAt" not in item:
        return _result(item, group)
    if item["data"]["baseCurrency"] != group.settings["currency"]:
        raise ApiError(Refusal.CURRENCY_LOCKED)
    edit = Edit(group)
    _leave_room(edit, 1)
    _count(edit, item, {**item, "deletedAt": None})
    edit.tell("entry.restored", group.actor(), entry=_about(item, group))
    version = item["version"]
    changes = {
        "deletedAt": None,
        "data": _touched(item, group),
        **store.by_date(group_id, item["data"]["date"], entry_id),
    }
    action = store.update_item(store.key_of(item), changes, version)
    return _write(edit, item, {**changes, "version": version + 1}, action)


@store.until_unchanged
def confirm_entry(group_id: str, user: str, entry_id: str) -> dict[str, Any]:
    """Say that I have received a payment."""
    group, item = _load_live(group_id, user, entry_id)
    if item["data"]["kind"] != "payment" or group.me not in _receivers(item["data"]):
        raise ApiError(Refusal.NOT_YOURS)
    if item["confirmed"]:
        return _result(item, group)
    edit = Edit(group)
    changes = {"confirmed": True}
    _count(edit, item, {**item, **changes})
    edit.tell("entry.confirmed", group.actor(), entry=_about(item, group))
    seen = {"version": item["version"], "deletedAt": None, "confirmed": False}
    return _write(edit, item, changes, store.update_item(store.key_of(item), changes, seen=seen))


@store.until_unchanged
def set_entry_image(group_id: str, user: str, entry_id: str, image_id: str | None) -> dict[str, Any]:
    """Attach an uploaded photo, or with None take it off. This never conflicts with a change of the entry."""
    group, item = _load_live(group_id, user, entry_id)
    old = item.get("imageId")
    if old == image_id:
        return _result(item, group)
    if image_id:
        images.keep(group_id, image_id, entry_id)
    edit = Edit(group)
    edit.tell("entry.image", group.actor(), entry=_about(item, group))
    changes = {"imageId": image_id}
    seen = {"imageId": old, "deletedAt": None}
    result = _write(edit, item, changes, store.update_item(store.key_of(item), changes, seen=seen))
    images.delete(group_id, old)
    return result
