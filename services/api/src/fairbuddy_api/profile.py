"""My profile, my start page, how I get paid, and deleting all of it."""

import os
from typing import TYPE_CHECKING, Any

from aws_lambda_powertools import Logger
from botocore import UNSIGNED
from botocore.exceptions import BotoCoreError, ClientError

from fairbuddy_api import activity, aws, clock, members, rules, store
from fairbuddy_api.domain.payment_details import needs_bic
from fairbuddy_api.domain.problems import Code, Problem
from fairbuddy_api.errors import ApiError, Refusal, check
from fairbuddy_api.ledger import Edit, Group, can_come_back, load_group, open_group

if TYPE_CHECKING:  # pragma: no mutate
    from fairbuddy_api.schemas import ActivityQuery, PaymentDetails, Profile
    from fairbuddy_api.store import Item

logger = Logger(child=True)

_METHODS = ("paypal", "bank", "other")
_LOOK = ("emoji", "color")
_TOMBSTONE_DAYS = 2


def require_live(profile: Item | None) -> None:
    """Answer 410 when the account is deleted. Its token still works for up to half an hour."""
    if profile and "deleted" in profile:
        raise ApiError(Refusal.ACCOUNT_DELETED)


def look(profile: Item) -> dict[str, str]:
    """Return what a spot takes over from the profile behind it."""
    return {key: profile["data"][key] for key in _LOOK}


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
    """Create what is due in all groups, but not more than one request has time for."""
    left = rules.MOST_AT_ONCE
    current = []
    for group in groups:
        after = rules.create_due(group, left) if left > 0 else group
        left -= after.header["revision"] - group.header["revision"]
        current.append(after)
    return current


def get_home(user: str) -> dict[str, Any]:
    """Return everything the start page needs."""
    profile, links = _read_account(user)
    live, deleted = _groups(user, links)
    return {
        "profile": profile["data"] if profile else None,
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
def _update_spot(group_id: str, user: str, old_name: str | None, new: dict[str, Any]) -> None:
    """Show a new avatar in a group, and a new name unless I use another one there."""
    try:
        group = load_group(group_id, user)
    except ApiError as error:
        if error.code is not Refusal.NOT_FOUND:
            raise
        return  # I left in the meantime, or the group was deleted.
    edit = Edit(group)
    spot = edit.members[group.me]
    if spot["name"] == old_name:
        spot["name"] = new["name"]
    spot |= {key: new[key] for key in _LOOK}
    if edit.settings != group.settings:
        edit.save()


@store.until_unchanged
def put_profile(user: str, wanted: Profile) -> dict[str, Any]:
    """Create or replace my profile. It is saved last, so a request that broke off can be repeated."""
    profile, links = _read_account(user)
    new = wanted.data()
    old = profile["data"] if profile else {}
    if any(old.get(key) != new[key] for key in ("name", *_LOOK)):
        for link in links:
            _update_spot(store.id_of(link), user, old.get("name"), new)
    if old != new:
        item = store.new_item(store.profile_key(user), data=new)
        store.transact([store.put_item(item, {"deleted": None})])
    return new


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
    """Replace how I get paid. Whoever pays is warned when a method has held another value before."""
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
            new[method] = value and {**value, "updatedAt": clock.now(), "changed": method in ever}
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
    mark = store.new_item(
        store.profile_key(user),
        deleted=True,
        **store.purge_after(_TOMBSTONE_DAYS, f"USER#{user}"),
    )
    store.transact([store.put_item(mark), store.remove_item(store.payment_key(user))])
    for link in store.query(store.profile_key(user).pk, ("GROUP#", "GROUP#~")):
        members.forget_account(user, link)
    _delete_sign_in(access_token)


def _delete_sign_in(access_token: str) -> None:
    """Delete the user in Cognito with the person's own token, which needs no rights of ours."""
    cognito = aws.client("cognito-idp", os.environ["AUTH_URL"], signature_version=UNSIGNED)
    try:
        cognito.delete_user(AccessToken=access_token)
    except cognito.exceptions.UserNotFoundException:
        return  # An earlier attempt got this far.
    except (BotoCoreError, ClientError) as error:
        logger.warning("sign_in_not_deleted", reason=type(error).__name__)
        raise ApiError(Refusal.BUSY) from error
