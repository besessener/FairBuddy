"""Who is told what: only that somebody else has changed my balance, or has put me into a group."""

from typing import TYPE_CHECKING, Any, Literal, NamedTuple

from fairbuddy_api import store
from fairbuddy_api.domain.currencies import EXPONENTS

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Mapping, Sequence

    from fairbuddy_api.store import Item

type Language = Literal["en", "de"]

LANGUAGES: tuple[Language, ...] = ("en", "de")
_TEXTS: dict[Language, dict[str, str]] = {
    "en": {
        "created": "{actor[name]} added {title}, {amount}",
        "updated": "{actor[name]} changed {title}, now {amount}",
        "deleted": "{actor[name]} deleted {title}, {amount}",
        "restored": "{actor[name]} brought back {title}, {amount}",
        "paid": "{payer[name]} paid you {amount}",
        "recorded_for_payee": "{actor[name]} recorded that {payer[name]} paid you {amount}",
        "recorded_for_payer": "{actor[name]} recorded that you paid {payee[name]} {amount}",
        "not_received": "{actor[name]} did not receive your payment of {amount}",
        "expense": "an expense",
        "refund": "money back",
        "payment": "a payment",
        "change": "{actor[name]} made 1 change",
        "changes": "{actor[name]} made {count} changes",
        "changes_of_several": "{count} changes",
        "added": "{actor[name]} added you to a group",
        "effect": "For you: {effect}",
    },
    "de": {
        "created": "{actor[name]} hat {title} hinzugefügt, {amount}",
        "updated": "{actor[name]} hat {title} geändert, jetzt {amount}",
        "deleted": "{actor[name]} hat {title} gelöscht, {amount}",
        "restored": "{actor[name]} hat {title} zurückgeholt, {amount}",
        "paid": "{payer[name]} hat dir {amount} gezahlt",
        "recorded_for_payee": "{actor[name]} hat eingetragen, dass {payer[name]} dir {amount} gezahlt hat",
        "recorded_for_payer": "{actor[name]} hat eingetragen, dass du {payee[name]} {amount} gezahlt hast",
        "not_received": "{actor[name]} hat deine Zahlung von {amount} nicht erhalten",
        "expense": "eine Ausgabe",
        "refund": "eine Erstattung",
        "payment": "eine Zahlung",
        "change": "{actor[name]} hat 1 Änderung gemacht",
        "changes": "{actor[name]} hat {count} Änderungen gemacht",
        "changes_of_several": "{count} Änderungen",
        "added": "{actor[name]} hat dich zu einer Gruppe hinzugefügt",
        "effect": "Für dich: {effect}",
    },
}
_SYMBOLS = {"EUR": "€", "USD": "$", "GBP": "£", "JPY": "¥"}
_COMMA_AND_POINT = str.maketrans(",.", ".,")


class Message(NamedTuple):
    """What one person is told about one group."""

    user: str
    group_id: str
    # The id of the last activity in it. Ids sort by time.
    newest: str
    title: str
    bodies: dict[Language, str]
    tag: str
    # What the address needs beside the group.
    query: str = ""
    is_added: bool = False


class _Change(NamedTuple):
    """What the records about one entry, or about one import, do to a balance."""

    record: Item
    effect: int
    # The main currency of the group at that time.
    counted_in: frozenset[str]

    @property
    def data(self) -> dict[str, Any]:
        """The last record that moved the balance."""
        return self.record["data"]


# ---------------------------------------------------------------- texts


def _money(amount: int, currency: str, language: Language) -> str:
    """Write an amount, with spaces at which no line breaks."""
    decimals = EXPONENTS[currency]
    whole, part = divmod(amount, 10**decimals)
    digits = f"{whole:,}" + (f".{part:0{decimals}}" if decimals else "")
    symbol = _SYMBOLS.get(currency)
    if language == "de":
        return f"{digits.translate(_COMMA_AND_POINT)}\N{NO-BREAK SPACE}{symbol or currency}"
    return f"{symbol}{digits}" if symbol else f"{currency}\N{NO-BREAK SPACE}{digits}"


def _effect_line(changes: Sequence[_Change], currency: str, language: Language) -> str:
    """Say what it means for a balance, unless that is nothing or was counted in a currency that the group has left."""
    effect = sum(change.effect for change in changes)
    if effect == 0 or any(change.counted_in != {currency} for change in changes):
        return ""
    sign = "+" if effect > 0 else "\N{MINUS SIGN}"
    return "\n" + _TEXTS[language]["effect"].format(effect=sign + _money(abs(effect), currency, language))


def _text_for(data: dict[str, Any], me: str) -> str:
    """Return which text tells somebody about one entry."""
    entry, what = data["entry"], data["type"].removeprefix("entry.")
    if entry["kind"] != "payment":
        return what
    if what == "created":
        if entry["payer"]["id"] == me:
            return "recorded_for_payer"
        return "paid" if entry["payer"]["id"] == data["actor"]["id"] else "recorded_for_payee"
    # Only the receiver of a payment who does not know of the money leaves a change in such a record.
    return "not_received" if what == "deleted" and data["changes"] else what


def _about_entry(change: _Change, me: str, currency: str, language: Language) -> str:
    texts, data = _TEXTS[language], change.data
    entry, text = data["entry"], _text_for(data, me)
    title = texts[entry["kind"]] if entry["kind"] == "payment" else entry["title"] or texts[entry["kind"]]
    amount = _money(entry["amount"], entry["currency"], language)
    line = texts[text].format(**{**entry, "actor": data["actor"], "title": title, "amount": amount})
    if text in {"created", "updated", "deleted", "restored"}:
        return line + _effect_line([change], currency, language)
    return line


def _about_many(changes: Sequence[_Change], currency: str, language: Language) -> str:
    count = sum(change.data["count"] or 1 for change in changes)
    actors = {change.data["actor"]["id"]: change.data["actor"] for change in changes}
    actor = next(iter(actors.values()))
    text = "changes_of_several" if len(actors) > 1 else "changes" if count > 1 else "change"
    line = _TEXTS[language][text].format(actor=actor, count=count)
    return line + _effect_line(changes, currency, language)


# ---------------------------------------------------------------- who is told


def _change_for(me: str, records: Sequence[Item]) -> _Change | None:
    """Return what these records about one entry come to for somebody, or None when that is no news."""
    mine = [record for record in records if me in record["data"].get("effect", {})]
    effect = sum(record["data"]["effect"][me] for record in mine)
    if effect == 0:
        return None
    # Whoever touched it last has seen it, even if that changed no balance. Rules act without anybody.
    actors = [record["data"]["actor"] for record in (mine[-1], records[-1])]
    if any(actor is None or actor["id"] == me for actor in actors):
        return None
    return _Change(mine[-1], effect, frozenset(record["data"]["effectIn"] for record in mine))


def _tell_changes(header: Item, me: str, entries: Mapping[str, Sequence[Item]]) -> Message | None:
    changes = [change for records in entries.values() if (change := _change_for(me, records))]
    if not changes:
        return None
    settings, group_id = header["data"], store.id_of_group(header)
    currency, newest = settings["currency"], max(store.id_of(change.record) for change in changes)
    told = settings["members"][me]["user"], group_id, newest, settings["name"]
    first = changes[0]
    if len(changes) > 1 or first.data["entry"] is None:
        bodies = {language: _about_many(changes, currency, language) for language in LANGUAGES}
        return Message(*told, bodies, group_id, "&view=activity")
    entry_id = first.data["entry"]["id"]
    bodies = {language: _about_entry(first, me, currency, language) for language in LANGUAGES}
    query = "&view=activity" if first.data["type"] == "entry.deleted" else f"&e={entry_id}"
    return Message(*told, bodies, entry_id, query)


def _tell_added(header: Item, me: str, records: Sequence[Item]) -> Message | None:
    """Tell somebody who was put into a group. Its name is left out: strangers could write anything there.

    All of these have one tag, so a new one takes the place of the last, however often somebody is put in.
    """
    found = [record for record in records if me in record["data"].get("added", ())]
    if not found:
        return None
    user, group_id, record = header["data"]["members"][me]["user"], store.id_of_group(header), found[-1]
    bodies = {language: _TEXTS[language]["added"].format(actor=record["data"]["actor"]) for language in LANGUAGES}
    return Message(user, group_id, store.id_of(record), "FairBuddy", bodies, "added", is_added=True)


def messages(header: Item, records: Sequence[Item]) -> list[Message]:
    """Return what the accounts of a group could be told about these records, which are in the order of their ids."""
    if "deletedAt" in header:
        return []
    entries: dict[str, list[Item]] = {}
    for record in records:
        # An import is about no entry by itself, so it stands alone.
        about = record["data"]["entry"]["id"] if record["data"]["entry"] else store.id_of(record)
        entries.setdefault(about, []).append(record)
    accounts = [member_id for member_id, spot in header["data"]["members"].items() if spot["user"]]
    found = [
        message for me in accounts for message in (_tell_added(header, me, records), _tell_changes(header, me, entries))
    ]
    return [message for message in found if message]


def is_wanted(message: Message, link: Item | None) -> bool:
    """Tell whether somebody still is in a group and wants to hear of it.

    Changes are only for people who have opened the group. Otherwise strangers could send them any text.
    """
    if link is None or link["archived"] or link.get("muted"):
        return False
    return (link["seen"] == 0) == message.is_added


def payload(message: Message, language: Language, site: str) -> dict[str, Any]:
    """Return a declarative push message. Safari and Firefox show it by themselves, for others our worker does."""
    return {
        "web_push": 8030,
        "notification": {
            "title": message.title,
            "body": message.bodies[language],
            "lang": language,
            "tag": message.tag,
            "navigate": f"{site}/group/?g={message.group_id}{message.query}",
            "icon": f"{site}/icon-192.png",
            "badge": f"{site}/badge.png",
        },
    }
