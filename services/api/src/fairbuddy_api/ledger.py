"""One group: the only way in, what everybody sees of it, and how it changes."""

from collections import Counter
from copy import deepcopy
from functools import reduce
from typing import TYPE_CHECKING, Any, NamedTuple

from aws_lambda_powertools import Logger

from fairbuddy_api import clock, images, store
from fairbuddy_api.domain.ids import B32, new_id, person_id
from fairbuddy_api.domain.members import default_split_with, default_split_without
from fairbuddy_api.errors import ApiError, Refusal

if TYPE_CHECKING:  # pragma: no mutate
    from fairbuddy_api.domain.members import DefaultSplit
    from fairbuddy_api.store import Action, Item, Key

logger = Logger(child=True)


class Group(NamedTuple):
    """A group as it was read, seen by one of its members."""

    header: Item
    link: Item
    me: str

    @property
    def id(self) -> str:
        """The id of the group."""
        return store.id_of_group(self.header)

    @property
    def settings(self) -> dict[str, Any]:
        """Name, currency, members and everything else without a counter."""
        return self.header["data"]

    @property
    def members(self) -> dict[str, dict[str, Any]]:
        """All spots in order of joining."""
        return self.settings["members"]

    @property
    def user(self) -> str:
        """My account."""
        return self.members[self.me]["user"]

    @property
    def is_owner(self) -> bool:
        """Whether the group is mine."""
        return self.settings["owner"] == self.me

    def active(self) -> list[str]:
        """Return the spots that new entries may name."""
        return [i for i, spot in self.members.items() if not spot["archived"]]

    def archived(self) -> list[str]:
        """Return the spots that new entries may not name."""
        return [i for i, spot in self.members.items() if spot["archived"]]

    def balance(self, member_id: str) -> int:
        """Return what somebody gets back, or owes when negative."""
        return self.header.get(f"bal#{member_id}", 0)

    def used(self, member_id: str) -> int:
        """Return how many entries name somebody, deleted ones included until they are purged."""
        return self.header.get(f"use#{member_id}", 0)

    @property
    def to_confirm(self) -> int:
        """How many payments to me wait for my confirmation. Those from before this was counted can make it negative."""
        return max(0, self.header.get(f"wait#{self.me}", 0))

    def is_balanced(self) -> bool:
        """Tell whether all balances add up to 0. If not, a counter is wrong: see docs/runbook.md."""
        return not sum(value for name, value in self.header.items() if name.startswith("bal#"))

    def spot(self, member_id: str) -> dict[str, Any]:
        """Return a spot, or answer 404."""
        if member_id not in self.members:
            raise ApiError(Refusal.NOT_FOUND)
        return self.members[member_id]

    def actor(self, member_id: str | None = None) -> dict[str, str]:
        """Return who somebody is at this moment, by default me."""
        chosen = member_id or self.me
        return {"id": chosen, "name": self.members[chosen]["name"]}

    def balances(self) -> dict[str, Any]:
        """Return Balances of client.ts."""
        return {"revision": self.header["revision"], "members": {i: self.balance(i) for i in self.members}}

    def view(self) -> dict[str, Any]:
        """Return Group of client.ts."""
        header, link, settings = self.header, self.link, self.settings
        image_id = settings["imageId"]
        return {
            "id": self.id,
            "name": settings["name"],
            "emoji": settings["emoji"],
            "color": settings["color"],
            "imageId": image_id,
            "imageUrl": images.url(self.id, image_id) if image_id else None,
            "currency": settings["currency"],
            "defaultSplit": settings["defaultSplit"],
            "me": self.me,
            "members": [self._member(i, spot) for i, spot in self.members.items()],
            "entryCount": header["entries"],
            "ruleCount": header["rules"],
            "version": header["version"],
            "revision": header["revision"],
            "activityCount": header["acts"],
            "lastActivityAt": header["lastActAt"],
            "lastActivityId": header["lastAct"],
            "unread": max(0, header["acts"] - link["seen"]),
            "toConfirm": self.to_confirm,
            "pinned": link["pinned"],
            "archived": link["archived"],
            "muted": link.get("muted", False),
            "createdAt": settings["createdAt"],
        }

    def _member(self, member_id: str, spot: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": member_id,
            "name": spot["name"],
            "emoji": spot["emoji"],
            "color": spot["color"],
            "imageId": spot.get("imageId"),
            "account": spot["user"] is not None,
            "owner": member_id == self.settings["owner"],
            "archived": spot["archived"],
            "personId": person_id(self.user, spot["user"]) if spot["user"] else None,
            "balance": self.balance(member_id),
            "used": self.used(member_id) > 0,
        }


def member_of(header: Item, user: str) -> str | None:
    """Return the spot of an account."""
    return next((i for i, spot in header["data"]["members"].items() if spot["user"] == user), None)


def open_group(header: Item | None, link: Item | None, user: str) -> Group | None:
    """Put together what was read, or return None for everybody without a spot. Deleted groups count too."""
    me = member_of(header, user) if header else None
    if header is None or link is None or me is None:
        return None
    group = Group(header, link, me)
    if not group.is_balanced():
        logger.error("balance_drift", group_id=group.id)
    return group


def read_group(group_id: str, user: str, *more: Key) -> tuple[Group, list[Item | None]]:
    """Read a group, deleted or not, and more of its items in one go. Answers 404 for everybody without a spot."""
    header, link, *items = store.batch_get([store.header_key(group_id), store.link_key(user, group_id), *more])
    group = open_group(header, link, user)
    if group is None:
        raise ApiError(Refusal.NOT_FOUND)
    return group, items


def load(group_id: str, user: str, *more: Key) -> tuple[Group, list[Item | None]]:
    """Read a group that is not deleted. Answers 404 for everybody without a spot."""
    group, items = read_group(group_id, user, *more)
    if "deletedAt" in group.header:
        raise ApiError(Refusal.NOT_FOUND)
    return group, items


def load_group(group_id: str, user: str) -> Group:
    """Read a group that is not deleted. Answers 404 for everybody without a spot."""
    return load(group_id, user)[0]


def time_of(ulid: str) -> int:
    """Return when an id was made, in milliseconds since 1970."""
    return reduce(lambda ms, char: ms * 32 + B32.index(char), ulid[:10], 0)


def _activity_id(after: str) -> str:
    """Return an id that sorts behind the last one, also within the same millisecond."""
    return new_id(max(clock.now_ms(), time_of(after) + 1))


def can_come_back(group: Group) -> bool:
    """Tell whether a deleted group is still safe from the sweep."""
    return store.purge_day(group.header) >= clock.today().isoformat()


def record(group_id: str, after: str, kind: str, actor: dict[str, str] | None, **about: object) -> Item:
    """Return an activity record that sorts behind the last one. `actor` is None when a rule acts."""
    activity_id = _activity_id(after)
    data: dict[str, Any] = {
        "at": clock.now(),
        "type": kind,
        "actor": actor,
        **dict.fromkeys(("entry", "member", "rule", "count")),
        "changes": [],
        **about,
    }
    before = data.pop("before", None)
    index = store.about_entry(group_id, data["entry"]["id"], activity_id) if data["entry"] else {}
    return store.new_item(store.activity_key(group_id, activity_id), before=before, data=data, **index)


class Edit:
    """A change of one group: collected here, then written in one transaction."""

    def __init__(self, group: Group) -> None:
        """Start from what was read. The write fails when settings, members or rules have changed since."""
        self.group = group
        self.settings = deepcopy(group.settings)
        self.changes: Item = {}
        self.add: Counter[str] = Counter()
        self.seen: dict[str, object] = {key: group.header.get(key) for key in ("version", "deletedAt")}
        self.actions: list[Action] = []
        # What changes in my link; None when the link itself goes away.
        self.link: Item | None = {}
        self._record: Item | None = None

    @property
    def members(self) -> dict[str, dict[str, Any]]:
        """The spots after this change."""
        return self.settings["members"]

    def watch(self, member_id: str) -> None:
        """Let the write fail when an entry that names this member arrives in the meantime."""
        for counter in (f"bal#{member_id}", f"use#{member_id}"):
            self.seen[counter] = self.group.header.get(counter, 0)

    def include(self, member_id: str) -> None:
        """Keep the default split right after somebody was added or came back."""
        self.settings["defaultSplit"] = default_split_with(self._default_split(), member_id)

    def exclude(self, member_id: str) -> None:
        """Keep the default split right after somebody was archived or removed."""
        self.settings["defaultSplit"] = default_split_without(self._default_split(), member_id)

    def _default_split(self) -> DefaultSplit:
        return self.settings["defaultSplit"]

    def tell(self, kind: str, actor: dict[str, str] | None, **about: object) -> None:
        """Set the activity record. `actor` is None when a rule acts."""
        self._record = record(self.group.id, self.group.header["lastAct"], kind, actor, **about)

    def save(self) -> Group:
        """Write everything and return the group as it is now."""
        group = self.group
        if self.settings != group.settings:
            self.changes["data"] = self.settings
            self.add["version"] = 1
        self.add["revision"] = 1
        link = {**group.link, **(self.link or {})}
        if self._record:
            told = self._record["data"]
            # For `notices`. The record outlasts what the entry says at this moment.
            if effect := {name[4:]: by for name, by in self.add.items() if name.startswith("bal#") and by}:
                told |= {"effect": effect, "effectIn": group.settings["currency"]}
            self.actions.append(store.add_item(self._record))
            self.changes |= {"lastAct": store.id_of(self._record), "lastActAt": told["at"]}
            self.add["acts"] = 1
            if told["actor"] and self.link is not None:
                # What I did myself is nothing new to me.
                self.actions.append(store.update_item(store.key_of(group.link), self.link, add={"seen": 1}))
                link["seen"] += 1
        header_key = store.key_of(group.header)
        actions = [store.update_item(header_key, self.changes, add=self.add, seen=self.seen), *self.actions]
        store.transact(actions)

        header = {**group.header, **self.changes}
        for counter, by in self.add.items():
            header[counter] = header.get(counter, 0) + by
        header = {name: value for name, value in header.items() if value is not None}
        return Group(header, link, link["memberId"])
