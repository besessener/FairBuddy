"""Groups: making, showing, changing, deleting and bringing back."""

from typing import TYPE_CHECKING, Any

from fairbuddy_api import activity, clock, entries, images, members, profile, rules, store
from fairbuddy_api.domain.members import check_default_split
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.domain.transfers import transfers
from fairbuddy_api.errors import ApiError, Refusal, check, limit_reached
from fairbuddy_api.ledger import Edit, Group, can_come_back, load_group, read_group, record
from fairbuddy_api.schemas import EntryQuery

if TYPE_CHECKING:  # pragma: no mutate
    from fairbuddy_api.schemas import GroupInput, GroupPatch, GroupQuery, LinkPatch

_NAMED_CHANGES = ("name", "emoji", "color", "currency")
_OTHER_CHANGES = ("defaultSplit",)
# Each takes two of the 100 actions that a transaction may have, and the group itself takes four.
_MOST_KNOWN = 48


@store.until_unchanged
def create_group(user: str, wanted: GroupInput) -> tuple[dict[str, Any], bool]:
    """Make a group with me as owner. Returns the stored one and whether it is new."""
    me = wanted.me
    keys = store.profile_key(user), store.header_key(wanted.id), store.link_key(user, wanted.id)
    mine, header, link = store.batch_get(keys)
    profile.require_live(mine)
    if header:
        if link and "deletedAt" not in header:
            return load_group(wanted.id, user).view(), False
        raise ApiError(Refusal.ID_TAKEN)
    if mine is None:
        raise ApiError(Refusal.PROFILE_REQUIRED)
    spots = members.new_spots(wanted.members, user, "members.{}.")
    if len({me.id, *spots}) <= len(wanted.members):
        check([Problem("members", Code.FORMAT)])
    accounts = [spot["user"] for spot in spots.values() if spot["user"]]
    if len(set(accounts)) < len(accounts):
        raise ApiError(Refusal.ALREADY_MEMBER)
    if len(accounts) > _MOST_KNOWN:
        raise limit_reached(Code.MEMBERS)
    members.require_room(user)
    joining = members.link_accounts(wanted.id, spots)

    account = {**members.open_spot(me.id, me.name), "user": user, **members.look(mine["data"])}
    settings = {
        "name": wanted.name,
        "emoji": wanted.emoji,
        "color": wanted.color,
        "imageId": None,
        "currency": wanted.currency,
        "defaultSplit": {"mode": "equal"},
        "invite": None,
        "members": {me.id: account, **spots},
        "owner": me.id,
        "createdAt": clock.now(),
    }
    # Sorts behind nothing: the time in the id of the group is that of the client.
    told = record(wanted.id, "0" * 26, "group.created", {"id": me.id, "name": me.name}, added=members.put_in(spots))
    header = store.new_item(
        store.header_key(wanted.id),
        **dict.fromkeys(("version", "revision", "acts"), 1),
        **dict.fromkeys(("entries", "rules"), 0),
        lastAct=store.id_of(told),
        lastActAt=told["data"]["at"],
        data=settings,
    )
    link = members.new_link(user, wanted.id, me.id, seen=1)
    store.transact(
        [
            *map(store.add_item, (header, told, link)),
            *joining,
            members.check_profile(user, mine),
        ],
    )
    return Group(header, link, me.id).view(), True


@store.until_unchanged
def get_group(group_id: str, user: str, wanted: GroupQuery) -> dict[str, Any] | None:
    """Return a group with what was asked for, or None when `known` is still its revision.

    A read is also the moment at which recurring expenses are created.
    """
    group = rules.create_due(load_group(group_id, user))
    if wanted.known == group.header["revision"]:
        return None
    page = None
    if wanted.entries:
        found = entries.read_page(group_id, EntryQuery.model_construct(limit=wanted.entries))
        page = entries.correct_page(found, activity.fresh_entries(group), wanted.entries).view()
    # Nothing settles balances that do not add up to 0, and `transfers` would never end.
    payments = transfers(group.balances()["members"]) if group.is_balanced() else []
    changes = activity.changes_since(group_id, wanted.since) if wanted.since else None
    return {
        "group": group.view(),
        "transfers": [{"from": payer, "to": to, "amount": amount} for payer, to, amount in payments],
        "page": page,
        "changes": changes and {"entries": [entries.view(item) for item in changes[0]], "removed": changes[1]},
    }


@store.until_unchanged
def update_group(group_id: str, user: str, patch: GroupPatch) -> dict[str, Any]:
    """Change settings. A request that changes nothing succeeds with any version."""
    group = load_group(group_id, user)
    given = patch.given()
    if "defaultSplit" in given:
        check(check_default_split(given["defaultSplit"], group.active(), group.archived()))
    edit = Edit(group)
    edit.settings |= given
    changes = activity.changes(group.settings, edit.settings, _NAMED_CHANGES, _OTHER_CHANGES)
    if not changes:
        return group.view()
    if patch.version != group.header["version"]:
        raise ApiError(Refusal.VERSION_CONFLICT, current=group.view())
    if edit.settings["currency"] != group.settings["currency"]:
        if group.header["entries"] or group.header["rules"]:
            raise ApiError(Refusal.CURRENCY_LOCKED)
        edit.seen |= {"entries": 0, "rules": 0}
    edit.tell("group.updated", group.actor(), changes=changes)
    return edit.save().view()


@store.until_unchanged
def delete_group(group_id: str, user: str, version: int) -> None:
    """Hide a group from everybody. The owner can bring it back for 30 days."""
    group, _ = read_group(group_id, user)
    if not group.is_owner:
        raise ApiError(Refusal.NOT_FOUND if "deletedAt" in group.header else Refusal.OWNER_ONLY)
    if "deletedAt" in group.header:
        return
    if version != group.header["version"]:
        raise ApiError(Refusal.VERSION_CONFLICT, current=group.view())
    edit = Edit(group)
    edit.changes |= {"deletedAt": clock.now(), **store.purge_after(store.KEEP_DAYS, f"GROUP#{group_id}")}
    edit.tell("group.deleted", group.actor())
    edit.save()


@store.until_unchanged
def restore_group(group_id: str, user: str) -> dict[str, Any]:
    """Bring a deleted group back, with everything in it."""
    group, _ = read_group(group_id, user)
    if not group.is_owner:
        raise ApiError(Refusal.NOT_FOUND if "deletedAt" in group.header else Refusal.OWNER_ONLY)
    if "deletedAt" not in group.header:
        return group.view()
    if not can_come_back(group):
        raise ApiError(Refusal.NOT_FOUND)
    edit = Edit(group)
    edit.changes |= dict.fromkeys(("deletedAt", "gsi1pk", "gsi1sk"))
    edit.tell("group.restored", group.actor())
    return edit.save().view()


@store.until_unchanged
def update_link(group_id: str, user: str, patch: LinkPatch) -> None:
    """Change what I alone keep about a group. What I have seen never becomes unseen."""
    group = load_group(group_id, user)
    link, given = group.link, patch.given()
    if "seen" in given:
        given["seen"] = max(link["seen"], min(given["seen"], group.header["acts"]))
    changes = {key: value for key, value in given.items() if link.get(key, False) != value}
    if changes:
        store.transact([store.update_item(store.key_of(link), changes, seen={"seen": link["seen"]})])


@store.until_unchanged
def set_group_image(group_id: str, user: str, image_id: str | None) -> dict[str, Any]:
    """Show an uploaded photo, or with None the emoji again."""
    group = load_group(group_id, user)
    old = group.settings["imageId"]
    if old == image_id:
        return group.view()
    if image_id:
        images.keep(group_id, image_id, images.GROUP)
    edit = Edit(group)
    edit.settings["imageId"] = image_id
    edit.tell("group.updated", group.actor(), changes=[{"field": "image", "from": None, "to": None}])
    result = edit.save().view()
    images.delete(group_id, old)
    return result
