"""My profile, my start page, how I get paid, and deleting all of it."""

import os
from itertools import chain
from typing import TYPE_CHECKING, Any

from aws_lambda_powertools import Logger
from botocore import UNSIGNED
from botocore.exceptions import BotoCoreError, ClientError

from fairbuddy_api import activity, aws, clock, devices, images, members, rules, store
from fairbuddy_api.domain import limits
from fairbuddy_api.domain.payment_details import needs_bic
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.errors import ApiError, Refusal, check
from fairbuddy_api.ledger import Edit, Group, can_come_back, load_group, open_group

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Collection, Iterable

    from fairbuddy_api.schemas import ActivityQuery, PaymentDetails, Profile
    from fairbuddy_api.store import Item

logger = Logger(child=True)

_METHODS = ("paypal", "bank", "other")
_TOMBSTONE_DAYS = 2


def require_live(profile: Item | None) -> None:
    """Answer 410 when the account is deleted. Its token still works for up to half an hour."""
    if profile and "deleted" in profile:
        raise ApiError(Refusal.ACCOUNT_DELETED)


def _view(profile: Item) -> dict[str, Any]:
    """Return Profile of client.ts. Those from before there were photos do not name one."""
    return {"imageId": None, **profile["data"]}


def _read_account(user: str) -> tuple[Item | None, list[Item]]:
    """Return the profile and the links to all groups, or answer 410."""
    items = {item["sk"]: item for item in store.query(store.profile_key(user).pk)}
    profile = items.get("PROFILE")
    require_live(profile)
    return profile, [item for sk, item in items.items() if sk.startswith("GROUP#")]


def _groups(user: str, links: list[Item]) -> tuple[list[Group], list[Group]]:
    """Return the groups behind links: live ones and deleted ones."""
    headers = store.batch_get([store.header_key(store.id_of(link)) for link in links])
    opened = [open_group(header, link, user) for header, link in zip(headers, links, strict=True)]
    groups = [group for group in opened if group]
    return (
        [group for group in groups if "deletedAt" not in group.header],
        [group for group in groups if "deletedAt" in group.header],
    )


# ---------------------------------------------------------------- start page and activity


def _create_due(groups: list[Group]) -> list[Group]:
    """Create what is due in all groups, but not more than one request has time for.

    Not in groups that this person has never opened: others can put them into those and leave a lot to create there.
    """
    left = rules.MOST_AT_ONCE
    current = []
    for group in groups:
        after = rules.create_due(group, left) if left > 0 and group.link["seen"] else group
        left -= after.header["revision"] - group.header["revision"]
        current.append(after)
    return current


def get_home(user: str) -> dict[str, Any]:
    """Return everything the start page needs."""
    profile, links = _read_account(user)
    live, deleted = _groups(user, links)
    if profile:
        # A change of the profile can have broken off before it was in every group.
        _update_spots(user, _view(profile), chain(live, deleted))
    return {
        "profile": _view(profile) if profile else None,
        "groups": [group.view() for group in _create_due(live)],
        "deletedGroups": [
            {
                "id": group.id,
                **{key: group.settings[key] for key in ("name", "emoji", "color")},
                "purgeAt": store.purge_day(group.header),
            }
            for group in deleted
            if group.is_owner and can_come_back(group)
        ],
    }


def list_activity(user: str, wanted: ActivityQuery) -> dict[str, Any]:
    """Return a page of what happened in all my groups."""
    _, links = _read_account(user)
    return activity.list_activity(_groups(user, links)[0], wanted)


# ---------------------------------------------------------------- profile


@store.until_unchanged
def _update_spot(group_id: str, user: str, old_name: str | None = None, change: dict[str, Any] | None = None) -> None:
    """Let my spot in a group look like my profile at this moment, or like it will after a change.

    With `old_name` it gets the new name too, unless I use another one there. A deleted group can come back, so it is
    no exception.
    """
    keys = store.header_key(group_id), store.link_key(user, group_id), store.profile_key(user)
    header, link, profile = store.batch_get(keys)
    require_live(profile)
    group = open_group(header, link, user)
    if group is None or profile is None:
        return  # I left in the meantime.
    edit = Edit(group)
    spot = edit.members[group.me]
    mine = {**profile["data"], **(change or {})}
    spot |= members.look(mine)
    if spot["name"] == old_name:
        spot["name"] = mine["name"]
    if edit.settings != group.settings:
        edit.actions.append(members.check_profile(user, profile))
        edit.save()


def _update_spots(user: str, mine: dict[str, Any], groups: Iterable[Group]) -> None:
    """Let my spots look like my profile, wherever they do not."""
    for group in groups:
        spot = group.members[group.me]
        if any(spot.get(key) != mine[key] for key in members.LOOK):
            _update_spot(group.id, user)


def _save(user: str, profile: Item | None, new: dict[str, Any]) -> dict[str, Any]:
    """Replace my profile."""
    if profile is None or _view(profile) != new:
        item = store.new_item(store.profile_key(user), data=new)
        # One request changes the photo and another one the rest, and neither may undo the other.
        store.transact([store.put_item(item, {"deleted": None, "data": profile and profile["data"]})])
    return new


def _show(user: str, mine: dict[str, Any]) -> dict[str, Any]:
    """Bring my groups in line with my profile.

    This comes after the profile was written: whoever gets into a group from then on takes over the new one. So no group
    is missed, and it is never too late to repeat a request that broke off.
    """
    _update_spots(user, mine, chain(*_groups(user, members.links_of(user))))
    return mine


@store.until_unchanged
def put_profile(user: str, wanted: Profile) -> dict[str, Any]:
    """Create or replace my profile, but for the photo."""
    profile, links = _read_account(user)
    old = _view(profile) if profile else {"imageId": None}
    new = {**wanted.data(), "imageId": old["imageId"]}
    if profile and old["name"] != new["name"]:
        # Before the profile, which still knows the old name when the request is repeated.
        for link in links:
            _update_spot(store.id_of(link), user, old["name"], wanted.data())
    return _show(user, _save(user, profile, new))


# ---------------------------------------------------------------- photo


def request_upload(user: str) -> dict[str, Any]:
    """Return an id and a form for a photo of me."""
    require_live(store.get(store.profile_key(user)))
    return images.request_upload(images.face_folder(user), limits.FACE_BYTES)


@store.until_unchanged
def set_image(user: str, image_id: str | None) -> dict[str, Any]:
    """Show an uploaded photo of me, or with None my emoji again.

    A request that broke off can be repeated: nothing here relies on what the profile says already.
    """
    profile = store.get(store.profile_key(user))
    require_live(profile)
    if profile is None:
        raise ApiError(Refusal.PROFILE_REQUIRED)
    if image_id:
        images.keep(images.face_folder(user), image_id, images.FACE)
    new = _save(user, profile, {**_view(profile), "imageId": image_id})
    _delete_other_images(user, image_id)
    return _show(user, new)


def _delete_other_images(user: str, image_id: str | None) -> None:
    """Delete all photos of me but the one in my profile, also what an earlier request has left behind."""
    folder = images.face_folder(user)
    found = images.find(folder)
    profile = store.get(store.profile_key(user))
    require_live(profile)
    present = profile and _view(profile)["imageId"]
    images.delete(folder, *(found - {present}))
    if image_id and image_id == present and image_id not in found:
        # Another request did the same for its photo, before mine was in the profile. The upload is still there.
        raise store.ChangedError


def get_faces(user: str, wanted: Collection[str]) -> dict[str, Any]:
    """Return where photos are: mine, and those of the people in my groups. Others are left out without a word.

    Groups name only the ids. To sign an address for every face in them would slow down each request.
    """
    profile, links = _read_account(user)
    owners = {_view(profile)["imageId"]: user} if profile else {}
    for group in _groups(user, links)[0]:
        owners |= {spot.get("imageId"): spot["user"] for spot in group.members.values()}
    return images.view_faces({i: owners[i] for i in wanted if i in owners})


# ---------------------------------------------------------------- payment details


def _details(item: Item | None) -> dict[str, Any]:
    data = item["data"] if item else {}
    return {method: data.get(method) for method in _METHODS}


def _read_payment(user: str) -> Item | None:
    profile, item = store.batch_get([store.profile_key(user), store.payment_key(user)])
    require_live(profile)
    return item


def get_payment_details(user: str) -> dict[str, Any]:
    """Return how I get paid."""
    return _details(_read_payment(user))


@store.until_unchanged
def put_payment_details(user: str, wanted: PaymentDetails) -> dict[str, Any]:
    """Replace how I get paid. Whoever pays is warned of all that is new, unless it was the first."""
    if wanted.bank and wanted.bank.bic is None and needs_bic(wanted.bank.iban):
        check([Problem("bank.bic", Code.BIC_REQUIRED)])
    stored = _read_payment(user)
    old = _details(stored)
    ever = stored["data"]["ever"] if stored else []
    given = wanted.data()
    new = {}
    for method in _METHODS:
        value, before = given[method], old[method]
        if value and before and all(before[key] == text for key, text in value.items()):
            new[method] = before
        else:
            new[method] = value and {**value, "updatedAt": clock.now(), "changed": bool(ever)}
    kept = [method for method in _METHODS if new[method] or method in ever]
    if new != old:
        item = store.new_item(store.payment_key(user), data={**new, "ever": kept})
        store.transact([store.put_item(item), store.check_item(store.profile_key(user), {"deleted": None})])
    return new


def get_member_payment_details(group_id: str, user: str, member_id: str) -> dict[str, Any]:
    """Return how somebody gets paid, but only while I owe and they are owed.

    Everybody can put people they know into a group and owe them something there. So those have to have seen the group.
    """
    group = load_group(group_id, user)
    spot = group.spot(member_id)
    if group.balance(group.me) >= 0 or group.balance(member_id) <= 0:
        raise ApiError(Refusal.NOT_OWING)
    if spot["user"] is None:
        return _details(None)
    link, details = store.batch_get([store.link_key(spot["user"], group_id), store.payment_key(spot["user"])])
    if link is None or link["seen"] == 0:
        raise ApiError(Refusal.NOT_OPENED)
    return _details(details)


# ---------------------------------------------------------------- deleting the account


def delete_account(user: str, access_token: str) -> None:
    """Delete everything about me but my name in shared groups. Every step can be repeated.

    The mark on the profile comes first: from then on the account cannot join or create anything.
    """
    _check_sign_in(access_token)
    mark = store.new_item(
        store.profile_key(user),
        deleted=True,
        **store.purge_after(_TOMBSTONE_DAYS, f"USER#{user}"),
    )
    store.transact([store.put_item(mark), store.remove_item(store.payment_key(user))])
    devices.erase(user)
    for link in members.links_of(user):
        members.forget_account(user, link)
    images.delete_all(images.face_folder(user))
    _delete_sign_in(access_token)


def _cognito() -> Any:  # noqa: ANN401
    """Return a client for what people may do with their own token, which needs no rights of ours."""
    return aws.client("cognito-idp", os.environ["AUTH_URL"], signature_version=UNSIGNED)


def _check_sign_in(access_token: str) -> None:
    """Refuse a token whose session was ended, before anything is gone. API Gateway does not see that."""
    cognito = _cognito()
    try:
        cognito.get_user(AccessToken=access_token)
    except cognito.exceptions.UserNotFoundException:
        return  # An earlier attempt got as far as the last step.
    except cognito.exceptions.NotAuthorizedException as error:
        raise ApiError(Refusal.UNAUTHORIZED) from error
    except (BotoCoreError, ClientError) as error:
        logger.warning("sign_in_not_checked", reason=type(error).__name__)
        raise ApiError(Refusal.BUSY) from error


def _delete_sign_in(access_token: str) -> None:
    """Delete the user in Cognito."""
    cognito = _cognito()
    try:
        cognito.delete_user(AccessToken=access_token)
    except cognito.exceptions.UserNotFoundException:
        return  # An earlier attempt got this far.
    except (BotoCoreError, ClientError) as error:
        logger.warning("sign_in_not_deleted", reason=type(error).__name__)
        raise ApiError(Refusal.BUSY) from error
