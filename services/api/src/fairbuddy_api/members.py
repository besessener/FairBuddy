"""Spots: adding, renaming, claiming and leaving."""

from typing import TYPE_CHECKING, Any, cast

from fairbuddy_api import clock, rules, store
from fairbuddy_api.domain import limits
from fairbuddy_api.domain.members import default_color, detach, next_owner
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.errors import ApiError, Refusal, check, limit_reached
from fairbuddy_api.ledger import Edit, Group, load_group, open_group

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Sequence

    from fairbuddy_api.domain.members import Spot
    from fairbuddy_api.schemas import Known, NewMember
    from fairbuddy_api.store import Action, Item, Key


_MOST_LINKS = 300
LOOK = ("emoji", "color", "imageId")


def open_spot(member_id: str, name: str) -> dict[str, Any]:
    """Return a spot without an account."""
    return {
        "user": None,
        "name": name,
        "emoji": None,
        "color": default_color(member_id),
        "imageId": None,
        "joinedAt": clock.now(),
        "archived": False,
    }


def look(profile: dict[str, Any]) -> dict[str, Any]:
    """Return what a spot takes over from the profile behind it. Those from before there were photos do not name one."""
    return {key: profile.get(key) for key in LOOK}


def check_profile(user: str, profile: Item) -> Action:
    """Let the write fail when that profile, which a spot was taken over from, is no longer the present one."""
    return store.check_item(store.profile_key(user), {"deleted": None, "data": profile["data"]})


def new_link(user: str, group_id: str, member_id: str, seen: int) -> Item:
    """Return what an account keeps about a group. `seen` is 0 until that person opens it or does something there."""
    key = store.link_key(user, group_id)
    return store.new_item(key, memberId=member_id, seen=seen, pinned=False, archived=False)


def links_of(user: str) -> list[Item]:
    """Return the links of an account to all its groups."""
    return list(store.query(store.profile_key(user).pk, ("GROUP#", "GROUP#~")))


def require_room(user: str) -> None:
    """Refuse to let me into more groups than my start page can show.

    Groups that were deleted do not count. But their links stay for a while, so there is a limit for these too.
    """
    links = links_of(user)
    if len(links) < limits.GROUPS:
        return
    headers = store.batch_get([store.header_key(store.id_of(link)) for link in links])
    live = sum(1 for header in headers if header and "deletedAt" not in header)
    if live >= limits.GROUPS or len(links) >= _MOST_LINKS:
        raise limit_reached(Code.GROUPS)


def check_size(edit: Edit) -> None:
    """Refuse a change after which the group has too many spots."""
    active = sum(1 for spot in edit.members.values() if not spot["archived"])
    if len(edit.members) > limits.SPOTS or active > limits.ACTIVE_MEMBERS:
        raise limit_reached(Code.MEMBERS)


# ---------------------------------------------------------------- people of my other groups


def _known_spot(known: Known, user: str, items: dict[Key, Item | None]) -> dict[str, Any] | None:
    """Return the spot of somebody in a group we both are in, or None when that is not so."""
    header = items[store.header_key(known.group_id)]
    group = open_group(header, items[store.link_key(user, known.group_id)], user)
    if group is None or "deletedAt" in group.header:
        return None
    spot = group.members.get(known.member_id)
    is_other_account = spot and spot["user"] not in {None, user}
    return spot if is_other_account else None


def new_spots(members: Sequence[NewMember], user: str, prefix: str = "") -> dict[str, dict[str, Any]]:
    """Return the spots for new members. Those with `known` belong to that person's account at once.

    `link_accounts` gives them their looks.

    Only people of groups that I am in can be added this way, so nobody can find out who has an account.
    """
    known_groups = [member.known.group_id for member in members if member.known]
    keys = [key for i in known_groups for key in (store.header_key(i), store.link_key(user, i))]
    items = dict(zip(keys, store.batch_get(keys), strict=True))
    spots, problems = {}, []
    for index, member in enumerate(members):
        spot = open_spot(member.id, member.name)
        if member.known:
            person = _known_spot(member.known, user, items)
            if person:
                spot["user"] = person["user"]
            else:
                problems.append(Problem(f"{prefix.format(index)}known", Code.KNOWN_PERSON))
        spots[member.id] = spot
    check(problems)
    return spots


def link_accounts(group_id: str, spots: dict[str, dict[str, Any]]) -> list[Action]:
    """Let new spots look like the accounts behind them, and return the links of these, who have seen nothing yet.

    An account that changes or is deleted at this moment lets the write fail.
    """
    taken = {member_id: spot for member_id, spot in spots.items() if spot["user"]}
    users = [spot["user"] for spot in taken.values()]
    checks = []
    for spot, profile in zip(taken.values(), store.batch_get([*map(store.profile_key, users)]), strict=True):
        if not profile or "deleted" in profile:
            raise ApiError(Refusal.INVALID, [Problem("known", Code.KNOWN_PERSON)])
        spot.update(look(profile["data"]))
        checks.append(check_profile(spot["user"], profile))
    # Deleted groups count here, so nobody can fill up the account of somebody else.
    for links in map(links_of, users):
        if len(links) >= limits.GROUPS or sum(link["seen"] == 0 for link in links) >= limits.UNOPENED:
            raise limit_reached(Code.GROUPS, "known")
    links = [new_link(spot["user"], group_id, member_id, 0) for member_id, spot in taken.items()]
    return [*map(store.add_item, links), *checks]


def put_in(spots: dict[str, dict[str, Any]]) -> list[str]:
    """Return the new spots whose accounts did not join by themselves. `notices` tells them."""
    return [member_id for member_id, spot in spots.items() if spot["user"]]


# ---------------------------------------------------------------- operations


@store.until_unchanged
def add_member(group_id: str, user: str, member: NewMember) -> tuple[dict[str, Any], bool]:
    """Add a spot. Returns the group and whether the spot is new."""
    group = load_group(group_id, user)
    if member.id in group.members:
        return group.view(), False
    spots = new_spots([member], user)
    account = spots[member.id]["user"]
    if account and any(spot["user"] == account for spot in group.members.values()):
        raise ApiError(Refusal.ALREADY_MEMBER)
    edit = Edit(group)
    edit.members.update(spots)
    check_size(edit)
    edit.include(member.id)
    edit.actions += link_accounts(group_id, spots)
    named = {"id": member.id, "name": member.name}
    edit.tell("member.added", group.actor(), member=named, added=put_in(spots))
    return edit.save().view(), True


@store.until_unchanged
def rename_member(group_id: str, user: str, member_id: str, name: str) -> dict[str, Any]:
    """Rename myself or an open spot."""
    group = load_group(group_id, user)
    spot = group.spot(member_id)
    if spot["user"] and member_id != group.me:
        raise ApiError(Refusal.NOT_YOURS)
    if spot["name"] == name:
        return group.view()
    edit = Edit(group)
    edit.members[member_id]["name"] = name
    renamed = {"field": "name", "from": spot["name"], "to": name}
    edit.tell("member.renamed", group.actor(), member={"id": member_id, "name": name}, changes=[renamed])
    return edit.save().view()


def _uses(group: Group, member_id: str) -> int:
    """Return how many entries name somebody, or how many rules when it is no entry."""
    return group.used(member_id) or rules.count_naming(group, member_id)


def _detach(edit: Edit, member_id: str) -> None:
    """Take the account off a spot. What becomes of the spot depends on what entries still need it for."""
    group = edit.group
    spot = edit.members[member_id]
    outcome = detach(group.balance(member_id), _uses(group, member_id))
    edit.watch(member_id)
    if spot["user"]:
        edit.actions.append(store.remove_item(store.link_key(spot["user"], group.id)))
    if outcome == "deleted":
        del edit.members[member_id]
        edit.changes |= {f"bal#{member_id}": None, f"use#{member_id}": None, f"wait#{member_id}": None}
    else:
        # Only the name stays, so that the others can finish their accounts.
        edit.members[member_id] = {
            **open_spot(member_id, spot["name"]),
            "joinedAt": spot["joinedAt"],
            "archived": outcome == "archived",
        }
    if outcome != "open" and not spot["archived"]:
        edit.exclude(member_id)
    owner = next_owner(cast("dict[str, Spot]", edit.members))
    if owner is None:
        # Nobody is left who could see the group. The next sweep removes it.
        edit.changes |= {
            "deletedAt": group.header.get("deletedAt", clock.now()),
            **store.purge_after(-1, f"GROUP#{group.id}"),
        }
    elif edit.settings["owner"] == member_id:
        edit.settings["owner"] = owner


def _remove(group: Group, member_id: str) -> Group:
    is_me = member_id == group.me
    edit = Edit(group)
    edit.tell("member.left" if is_me else "member.removed", group.actor(), member=group.actor(member_id))
    invite = group.settings["invite"]
    if is_me:
        edit.link = None
    elif group.members[member_id]["user"] and invite:
        # They know the code, and whoever was removed must not come back with it.
        edit.settings["invite"] = None
        edit.actions.append(store.remove_item(store.invite_key(invite["code"])))
    _detach(edit, member_id)
    return edit.save()


@store.until_unchanged
def remove_member(group_id: str, user: str, member_id: str) -> dict[str, Any] | None:
    """Remove somebody, or leave when it is me. Leaving is never refused. Returns None when I left."""
    group = load_group(group_id, user)
    spot = group.members.get(member_id)
    if spot is None:
        return group.view()
    if member_id == group.me:
        _remove(group, member_id)
        return None
    if spot["user"] and not group.is_owner:
        raise ApiError(Refusal.OWNER_ONLY)
    if not spot["user"] and _uses(group, member_id):
        if spot["archived"]:
            return group.view()
        if group.balance(member_id):
            raise ApiError(Refusal.SPOT_IN_USE)
    return _remove(group, member_id).view()


@store.until_unchanged
def forget_account(user: str, link: Item) -> None:
    """Take a deleted account out of one group, even if that group is deleted too."""
    header = store.get(store.header_key(store.id_of(link)))
    group = open_group(header, link, user)
    if group:
        _remove(group, group.me)
    else:
        store.transact([store.remove_item(store.key_of(link))])


def take_spot(edit: Edit, member_id: str, account: dict[str, Any]) -> None:
    """Put an account on an open spot. The spot keeps its name; an archived one comes back."""
    spot = edit.members[member_id]
    if spot["user"]:
        raise ApiError(Refusal.SPOT_TAKEN)
    edit.members[member_id] = {**account, "name": spot["name"], "archived": False}
    if spot["archived"]:
        check_size(edit)
        edit.include(member_id)


@store.until_unchanged
def claim_member(group_id: str, user: str, member_id: str) -> dict[str, Any]:
    """Move my account to an open spot, after I joined as somebody new. My present spot goes away.

    It is still me, so the rules that name me go on with the new spot.
    """
    group = load_group(group_id, user)
    if member_id == group.me:
        return group.view()
    group.spot(member_id)
    edit = Edit(group)
    take_spot(edit, member_id, edit.members.pop(group.me))
    if group.used(group.me):
        raise ApiError(Refusal.SPOT_IN_USE)
    edit.exclude(group.me)
    edit.watch(group.me)
    edit.changes |= {f"bal#{group.me}": None, f"use#{group.me}": None, f"wait#{group.me}": None}
    if group.is_owner:
        edit.settings["owner"] = member_id
    rules.hand_over(edit, group.me, member_id)
    edit.link = {"memberId": member_id}
    actor = group.actor(member_id)
    edit.tell("member.joined", actor, member=actor)
    return edit.save().view()
