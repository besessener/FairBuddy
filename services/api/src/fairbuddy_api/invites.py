"""Invitations: one secret code per group, valid for 30 days."""

import re
import secrets
from typing import TYPE_CHECKING, Any

from fairbuddy_api import clock, members, profile, store
from fairbuddy_api.errors import ApiError, Refusal
from fairbuddy_api.ledger import Edit, Group, load_group, member_of

if TYPE_CHECKING:  # pragma: no mutate
    from fairbuddy_api.schemas import JoinInput
    from fairbuddy_api.store import Item, Key

_BYTES = 16
_CODE = re.compile("[A-Za-z0-9_-]{22}")
_VALID_MS = 30 * 86_400_000


def _is_valid(invite: dict[str, Any]) -> bool:
    return invite["expiresAt"] > clock.now()


@store.until_unchanged
def get_invite(group_id: str, user: str, *, reset: bool) -> dict[str, str]:
    """Return the code of a group, a new one if there is none or if the owner wants the old one to stop working."""
    group = load_group(group_id, user)
    if reset and not group.is_owner:
        raise ApiError(Refusal.OWNER_ONLY)
    old = group.settings["invite"]
    if reset or not old or not _is_valid(old):
        code = secrets.token_urlsafe(_BYTES)
        expires_at = clock.iso(clock.now_ms() + _VALID_MS)
        edit = Edit(group)
        edit.settings["invite"] = {"code": code, "expiresAt": expires_at, "by": group.me}
        edit.actions.append(store.add_item(store.new_item(store.invite_key(code), groupId=group_id)))
        if old:
            edit.actions.append(store.remove_item(store.invite_key(old["code"])))
        group = edit.save()
    invite = group.settings["invite"]
    return {"code": invite["code"], "expiresAt": invite["expiresAt"]}


def _open(code: str, *more: Key) -> tuple[Item, list[Item | None]]:
    """Return the group behind a code and more items. Unknown, expired and reset codes look the same."""
    pointer = store.get(store.invite_key(code)) if _CODE.fullmatch(code) else None
    header, *items = store.batch_get([store.header_key(pointer["groupId"]), *more]) if pointer else (None,)
    invite = header["data"]["invite"] if header and "deletedAt" not in header else None
    if header is None or not invite or invite["code"] != code or not _is_valid(invite):
        raise ApiError(Refusal.INVITE_INVALID)
    return header, items


def _preview(header: Item) -> dict[str, Any]:
    settings = header["data"]
    spots = settings["members"]
    host = spots.get(settings["invite"]["by"]) or spots[settings["owner"]]
    return {**{key: settings[key] for key in ("name", "emoji", "color")}, "invitedBy": host["name"]}


def preview_invite(code: str) -> dict[str, Any]:
    """Return what somebody without an account may see."""
    header, _ = _open(code)
    return _preview(header)


def open_invite(code: str, user: str) -> dict[str, Any]:
    """Return what somebody needs to join, above all the spots that wait for an account."""
    header, (mine,) = _open(code, store.profile_key(user))
    profile.require_live(mine)
    spots = header["data"]["members"]
    return {
        **_preview(header),
        "memberCount": sum(1 for spot in spots.values() if not spot["archived"]),
        "spots": [{"id": i, "name": spot["name"]} for i, spot in spots.items() if spot["user"] is None],
        "joinedGroupId": store.id_of_group(header) if member_of(header, user) else None,
    }


@store.until_unchanged
def join_invite(code: str, user: str, wanted: JoinInput) -> dict[str, str]:
    """Join a group on an open spot or as somebody new. Whoever is in already stays where they are.

    The write depends on the version of the group, so a code that is reset at this moment lets nobody in.
    """
    header, (mine,) = _open(code, store.profile_key(user))
    profile.require_live(mine)
    group_id = store.id_of_group(header)
    if joined := member_of(header, user):
        return {"groupId": group_id, "memberId": joined}
    if mine is None:
        raise ApiError(Refusal.PROFILE_REQUIRED)
    member_id = wanted.new.id if wanted.new else wanted.claim
    link = members.new_link(user, group_id, member_id, header["acts"] + 1)
    edit = Edit(Group(header, link, member_id))
    account = {"user": user, "joinedAt": clock.now(), **profile.look(mine)}
    if wanted.new:
        if member_id in edit.members:
            raise ApiError(Refusal.ID_TAKEN)
        edit.members[member_id] = {**members.open_spot(member_id, wanted.new.name), **account}
        members.check_size(edit)
        edit.include(member_id)
    else:
        if member_id not in edit.members:
            raise ApiError(Refusal.NOT_FOUND)
        members.take_spot(edit, member_id, account)
    members.require_room(user)
    actor = {"id": member_id, "name": edit.members[member_id]["name"]}
    edit.tell("member.joined", actor, member=actor)
    edit.link = None
    edit.actions += [store.add_item(link), store.check_item(store.profile_key(user), {"deleted": None})]
    edit.save()
    return {"groupId": group_id, "memberId": member_id}
