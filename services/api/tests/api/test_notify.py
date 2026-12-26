"""Who is told what, from the change in the table to the message on a device."""
# ruff: noqa: PLR2004, RUF001

import json
import logging
import os
import re
import subprocess
import sys
import threading
import time
from http.client import BadStatusLine
from types import SimpleNamespace
from typing import Any, cast

import pytest
from botocore.exceptions import ClientError
from fairbuddy_api import devices, notices, notify, store, webpush
from fairbuddy_api.ledger import record

from .conftest import Context
from .test_devices import NOW, save

SITE = "http://localhost:4173/FairBuddy"
NBSP = "\N{NO-BREAK SPACE}"


def hand_over(changes, *left_ms):
    """Call the Lambda like the stream does."""
    notify.lambda_handler(changes, cast("Any", Context(left_ms=list(left_ms))))


@pytest.fixture
def service(monkeypatch):
    """Return what the push services got, and what they answer to whom."""
    got = SimpleNamespace(sent=[], answers={}, sizes=[])

    def send(device, text):
        name = device["endpoint"].rpartition("/")[2]
        got.sent.append((name, json.loads(text)))
        got.sizes.append(len(text))
        answer = got.answers.get(name, 201)
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(webpush, "send", send)
    return got


@pytest.fixture
def tell(world, service):
    """Return a function that passes on what has happened and returns who got what."""

    def run(*left_ms):
        service.sent.clear()
        hand_over(world.changes(), *left_ms)
        return {name: message["notification"] for name, message in sorted(service.sent)}

    return run


@pytest.fixture
def people(world, team, tell):
    """Return Ada, Ben and Mia, who all are in the group. Each has a device; that of Ben is German."""
    found = SimpleNamespace(ada=team.owner, ben=team.join("Ben"), mia=team.join("Mia"), team=team)
    save(found.ada, "ada")
    save(found.ben, "ben", language="de")
    save(found.mia, "mia")
    world.ms += 60_000
    tell()
    return found


def bodies(told):
    return {name: message["body"] for name, message in told.items()}


def change(team, by, entry, **changes):
    """Let somebody change an entry."""
    kept = {key: value for key, value in entry.items() if key in team.expense() and key != "id"}
    return by.put(f"{team.path}/entries/{entry['id']}", {**kept, **changes, "version": entry["version"]})["entry"]


def remove(team, by, entry):
    return by.delete(f"{team.path}/entries/{entry['id']}", version=entry["version"])["entry"]


# ---------------------------------------------------------------- texts


def test_the_whole_message(people, tell, service):
    entry = people.team.add(people.team.expense(4800))
    told = tell()
    assert told.keys() == {"ben", "mia"}
    assert dict(service.sent)["mia"] == {
        "web_push": 8030,
        "notification": {
            "title": "Lisbon",
            "body": "Ada added Dinner, €48.00\nFor you: −€16.00",
            "lang": "en",
            "tag": entry["id"],
            "navigate": f"{SITE}/group/?g={people.team.id}&e={entry['id']}",
            "icon": f"{SITE}/icon-192.png",
            "badge": f"{SITE}/badge.png",
        },
    }
    assert told["ben"] == {
        **told["mia"],
        "body": f"Ada hat Dinner hinzugefügt, 48,00{NBSP}€\nFür dich: −16,00{NBSP}€",
        "lang": "de",
    }


def test_what_becomes_of_an_expense(people, tell):
    team, ada = people.team, people.ada
    activity = f"{SITE}/group/?g={team.id}&view=activity"
    entry = team.add(team.expense(4800))
    tell()

    page = f"{SITE}/group/?g={team.id}&e={entry['id']}"
    entry = change(team, ada, entry, amount=6000, baseAmount=6000, payers={team.spots["Ada"]: 6000})
    told = tell()
    assert bodies(told) == {
        "ben": f"Ada hat Dinner geändert, jetzt 60,00{NBSP}€\nFür dich: −4,00{NBSP}€",
        "mia": "Ada changed Dinner, now €60.00\nFor you: −€4.00",
    }
    assert {(message["tag"], message["navigate"]) for message in told.values()} == {(entry["id"], page)}

    remove(team, people.mia, entry)
    told = tell()
    assert bodies(told) == {
        "ada": "Mia deleted Dinner, €60.00\nFor you: −€40.00",
        "ben": f"Mia hat Dinner gelöscht, 60,00{NBSP}€\nFür dich: +20,00{NBSP}€",
    }
    assert {(message["tag"], message["navigate"]) for message in told.values()} == {(entry["id"], activity)}

    people.mia.post(f"{team.path}/entries/{entry['id']}/restore", status=200)
    told = tell()
    assert bodies(told) == {
        "ada": "Mia brought back Dinner, €60.00\nFor you: +€40.00",
        "ben": f"Mia hat Dinner zurückgeholt, 60,00{NBSP}€\nFür dich: −20,00{NBSP}€",
    }
    assert {(message["tag"], message["navigate"]) for message in told.values()} == {(entry["id"], page)}


@pytest.mark.parametrize(
    ("changes", "english", "german"),
    [
        ({"title": ""}, "Ada added an expense, €30.00", "Ada hat eine Ausgabe hinzugefügt, 30,00"),
        (
            {"title": "", "kind": "refund"},
            "Ada added money back, €30.00",
            "Ada hat eine Erstattung hinzugefügt, 30,00",
        ),
        ({"title": "{x}", "kind": "refund"}, "Ada added {x}, €30.00", "Ada hat {x} hinzugefügt, 30,00"),
    ],
)
def test_titles(people, tell, changes, english, german):
    people.team.add(people.team.expense(3000, **changes))
    told = bodies(tell())
    sign = "+" if "kind" in changes else "−"
    assert told["mia"] == f"{english}\nFor you: {sign}€10.00"
    assert told["ben"] == f"{german}{NBSP}€\nFür dich: {sign}10,00{NBSP}€"


@pytest.mark.parametrize(
    ("amount", "currency", "texts"),
    [
        (100_000_000_000, "USD", ("$1,000,000,000.00", "1.000.000.000,00~$")),
        (123_450, "GBP", ("£1,234.50", "1.234,50~£")),
        (99_999, "USD", ("$999.99", "999,99~$")),
        (5, "CHF", ("CHF~0.05", "0,05~CHF")),
        (1234, "JPY", ("¥1,234", "1.234~¥")),
        (12, "ISK", ("ISK~12", "12~ISK")),
        (1005, "KWD", ("KWD~1.005", "1,005~KWD")),
    ],
)
def test_amounts(people, tell, amount, currency, texts):
    """The ~ stands for a space at which no line breaks."""
    people.team.add(people.team.expense(amount, people="Ben Mia", currency=currency, baseAmount=4))
    told = bodies(tell())
    english, german = (text.replace("~", NBSP) for text in texts)
    # My part is in the currency of the group.
    assert told["mia"] == f"Ada added Dinner, {english}\nFor you: −€0.02"
    assert told["ben"] == f"Ada hat Dinner hinzugefügt, {german}\nFür dich: −0,02{NBSP}€"


def test_a_single_cent(people, tell):
    people.team.add(people.team.expense(3, kind="refund"))
    assert tell()["mia"]["body"] == "Ada added Dinner, €0.03\nFor you: +€0.01"


def test_the_currency_of_the_group(world, people, tell):
    swiss = world.group(people.ada, "Mia", currency="CHF")
    swiss.join("Mia", people.mia)
    tell()
    swiss.add(swiss.expense(3000, currency="CHF"))
    assert tell()["mia"]["body"] == f"Ada added Dinner, CHF{NBSP}30.00\nFor you: −CHF{NBSP}15.00"


def test_an_amount_in_a_currency_that_the_group_has_left_is_not_shown(people, tell):
    team = people.team
    entry = team.add()
    tell()
    remove(team, people.ada, entry)
    people.ada.call("PATCH", team.path, {"version": team.read()["version"], "currency": "JPY"})
    assert tell()["mia"]["body"] == "Ada deleted Dinner, €30.00"

    team.add(team.expense(3000, currency="JPY"))
    team.add(team.expense(3000, currency="JPY"))
    told = tell()["mia"]["body"]
    assert told == "Ada made 2 changes\nFor you: −¥2,000"


def test_payments(people, tell):
    team = people.team
    team.add(team.payment("Ben", "Ada", 3200), by=people.ben)
    assert bodies(tell()) == {"ada": "Ben paid you €32.00"}
    team.add(team.payment("Ada", "Ben", 3200), by=people.ada)
    assert bodies(tell()) == {"ben": f"Ada hat dir 32,00{NBSP}€ gezahlt"}

    team.add(team.payment("Ben", "Ada", 3200, title="Rent"), by=people.mia)
    assert bodies(tell()) == {
        "ada": "Mia recorded that Ben paid you €32.00",
        "ben": f"Mia hat eingetragen, dass du Ada 32,00{NBSP}€ gezahlt hast",
    }
    entry = team.add(team.payment("Mia", "Ben", 3200), by=people.ada)
    told = tell()
    assert bodies(told) == {
        "ben": f"Ada hat eingetragen, dass Mia dir 32,00{NBSP}€ gezahlt hat",
        "mia": "Ada recorded that you paid Ben €32.00",
    }
    assert told["mia"]["navigate"].endswith(f"&e={entry['id']}")


def test_a_payment_that_did_not_arrive(people, tell):
    team = people.team
    for payer, person, text in (
        ("Mia", people.mia, "Ben did not receive your payment of €32.00"),
        ("Ben", people.ben, f"Mia hat deine Zahlung von 32,00{NBSP}€ nicht erhalten"),
    ):
        to, receiver = ("Ben", people.ben) if payer == "Mia" else ("Mia", people.mia)
        entry = team.add(team.payment(payer, to, 3200, title="Rent"), by=person)
        tell()
        remove(team, receiver, entry)
        told = tell()
        assert bodies(told) == {payer.lower(): text}
        assert told[payer.lower()]["navigate"].endswith("&view=activity")


def test_other_changes_of_a_payment(people, tell):
    team, spots = people.team, people.team.spots
    entry = team.add(team.payment("Mia", "Ben", 3200, title="Rent"), by=people.ada)
    tell()
    values = {"mode": "exact", "values": {spots["Ben"]: 4000}}
    entry = change(team, people.ada, entry, amount=4000, baseAmount=4000, payers={spots["Mia"]: 4000}, split=values)
    assert bodies(tell()) == {
        "ben": f"Ada hat eine Zahlung geändert, jetzt 40,00{NBSP}€\nFür dich: −8,00{NBSP}€",
        "mia": "Ada changed a payment, now €40.00\nFor you: +€8.00",
    }
    remove(team, people.ada, entry)
    assert bodies(tell()) == {
        "ben": f"Ada hat eine Zahlung gelöscht, 40,00{NBSP}€\nFür dich: +40,00{NBSP}€",
        "mia": "Ada deleted a payment, €40.00\nFor you: −€40.00",
    }
    people.ada.post(f"{team.path}/entries/{entry['id']}/restore", status=200)
    assert bodies(tell()) == {
        "ben": f"Ada hat eine Zahlung zurückgeholt, 40,00{NBSP}€\nFür dich: −40,00{NBSP}€",
        "mia": "Ada brought back a payment, €40.00\nFor you: +€40.00",
    }


def test_several_entries_become_one_message(people, tell):
    team = people.team
    for amount in (3000, 600):
        team.add(team.expense(amount))
    team.add(team.expense(300, payer="Mia", people="Mia Ben"))
    told = tell()
    assert bodies(told) == {
        "ben": f"Ada hat 3 Änderungen gemacht\nFür dich: −13,50{NBSP}€",
        "mia": "Ada made 3 changes\nFor you: −€10.50",
    }
    assert {(message["title"], message["tag"], message["navigate"]) for message in told.values()} == {
        ("Lisbon", team.id, f"{SITE}/group/?g={team.id}&view=activity"),
    }

    team.add(team.expense(3000))
    team.add(team.expense(3000, payer="Ben"), by=people.mia)
    assert bodies(tell()) == {
        "ada": "Mia added Dinner, €30.00\nFor you: −€10.00",
        "ben": f"2 Änderungen\nFür dich: +10,00{NBSP}€",
        "mia": "Ada added Dinner, €30.00\nFor you: −€10.00",
    }

    for _ in range(2):
        team.add()
    assert tell()["mia"]["body"] == "Ada made 2 changes\nFor you: −€20.00"

    # Nothing is left of these two but the news.
    team.add(team.expense(500, payer="Ada", people="Mia"))
    team.add(team.payment("Mia", "Ada", 500), by=people.ben)
    assert bodies(tell()) == {"ada": "Ben recorded that Mia paid you €5.00", "mia": "2 changes"}


def test_an_import_counts_as_all_its_entries(people, tell):
    team = people.team

    def add(count):
        entries = [team.expense(300) for _ in range(count)]
        people.ada.post(f"{team.path}/entries/batch", {"entries": entries}, 200)

    add(4)
    told = tell()
    assert bodies(told) == {
        "ben": f"Ada hat 4 Änderungen gemacht\nFür dich: −4,00{NBSP}€",
        "mia": "Ada made 4 changes\nFor you: −€4.00",
    }
    assert (told["mia"]["tag"], told["mia"]["navigate"]) == (team.id, f"{SITE}/group/?g={team.id}&view=activity")
    add(1)
    assert bodies(tell()) == {
        "ben": f"Ada hat 1 Änderung gemacht\nFür dich: −1,00{NBSP}€",
        "mia": "Ada made 1 change\nFor you: −€1.00",
    }
    add(2)
    team.add(team.expense(300), by=people.ben)
    assert tell()["mia"]["body"] == "3 changes\nFor you: −€3.00"


def test_the_longest_texts_fit(people, tell, service):
    team, wide = people.team, "\N{FOX FACE}"
    member = f"{team.path}/members/{team.spots['Ada']}"
    people.ada.patch(member, {"name": wide * 40})
    people.ben.patch(f"{team.path}/members/{team.spots['Ben']}", {"name": wide * 40})
    people.ada.patch(team.path, {"name": wide * 60, "version": team.read()["version"]})
    changes = {"currency": "CHF", "baseAmount": 100_000_000_000}
    team.add(team.expense(100_000_000_000, title=wide * 80, **changes))
    tell()
    team.add(team.payment("Mia", "Ben", 100_000_000_000, **changes))
    tell()
    # Firefox on Android may take 2,744 bytes, others more.
    assert 1000 < max(service.sizes) < 1500


# ---------------------------------------------------------------- who is told


def test_what_changes_no_balance_is_no_news(people, tell):
    team = people.team
    entry = team.add(team.expense(300, people="Ada"))
    assert tell() == {}
    entry = team.add(team.expense(3000, payer="Ada", people="Ada Mia"))
    assert tell().keys() == {"mia"}
    change(team, people.ada, entry, title="Lunch", note="x", date="2026-06-11", category="other")
    payment = team.add(team.payment("Ben", "Ada", 500), by=people.ben)
    assert tell().keys() == {"ada"}
    people.ada.post(f"{team.path}/entries/{payment['id']}/confirm", status=200)
    people.ada.patch(team.path, {"name": "Porto", "version": team.read()["version"]})
    people.ben.patch(f"{team.path}/members/{team.spots['Ben']}", {"name": "Benny"})
    people.ben.delete(f"{team.path}/members/{team.spots['Ben']}", status=204)
    assert tell() == {}


def test_what_was_undone_at_once_is_no_news(people, tell):
    team = people.team
    remove(team, people.ada, team.add())
    assert tell() == {}
    entry = team.add(team.expense(4800))
    entry = change(team, people.ada, entry, title="Lunch")
    entry = change(team, people.ada, entry, amount=6000, baseAmount=6000, payers={team.spots["Ada"]: 6000})
    # One entry, whatever happened to it: its present state and all of its effect.
    assert tell()["mia"]["body"] == "Ada changed Lunch, now €60.00\nFor you: −€20.00"
    remove(team, people.ada, entry)
    people.ada.post(f"{team.path}/entries/{entry['id']}/restore", status=200)
    assert tell() == {}


def test_the_last_one_who_moved_my_balance_counts(people, tell):
    team = people.team
    entry = team.add(team.expense(3000, payer="Mia"), by=people.mia)
    change(team, people.ada, entry, amount=6000, baseAmount=6000, payers={team.spots["Mia"]: 6000})
    assert bodies(tell()) == {
        "ben": f"Ada hat Dinner geändert, jetzt 60,00{NBSP}€\nFür dich: −20,00{NBSP}€",
        "mia": "Ada changed Dinner, now €60.00\nFor you: +€40.00",
    }


def test_what_i_touched_last_is_no_news_to_me(people, tell):
    team = people.team
    # Mia only corrects the title of what Ada did. That moves no balance, so Ada hears nothing.
    entry = team.add(team.expense(4800))
    change(team, people.mia, entry, title="Lunch")
    told = tell()
    assert bodies(told) == {"ben": f"Ada hat Dinner hinzugefügt, 48,00{NBSP}€\nFür dich: −16,00{NBSP}€"}


def test_rules_are_silent(world, people, tell):
    team = people.team
    people.ada.post(f"{team.path}/rules", team.rule())
    world.pass_days(20)
    team.read(people.mia)
    assert team.activity()[-1] == "entry.created"
    assert tell() == {}
    (entry,) = people.ada.get(f"{team.path}/entries")["items"]
    remove(team, people.ada, entry)
    assert bodies(tell())["mia"] == "Ada deleted Rent, €30.00\nFor you: +€10.00"


def test_groups_that_are_muted_or_archived(people, tell):
    team = people.team
    mine = f"{team.path}/me"
    for setting in ("muted", "archived"):
        for value, names in ((True, {"ben"}), (False, {"ben", "mia"})):
            people.mia.patch(mine, {setting: value}, 204)
            team.add()
            assert tell().keys() == names, (setting, value)


def test_people_who_are_no_longer_there(world, people, tell, sign_in_deleted):
    team = people.team
    team.add()
    people.mia.delete(f"{team.path}/members/{team.spots['Mia']}", status=204)
    people.ben.delete("/me", 204)
    assert sign_in_deleted
    assert tell() == {}
    # She is back on another spot, which the entry does not name.
    team.add(team.expense(300, people="Ada Mia"))
    code = people.ada.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    people.mia.post(f"/invites/{code}/join", {"new": {"id": world.id("MEMB"), "name": "Mia"}}, 200)
    assert tell() == {}


def test_groups_that_are_no_longer_there(people, tell):
    team = people.team
    team.add()
    people.ada.delete(team.path, 204, version=team.read()["version"])
    assert tell() == {}
    people.ada.post(f"{team.path}/restore", status=200)
    team.add()
    store.remove_all([store.header_key(team.id)])
    assert tell() == {}


def test_being_put_into_a_group(world, people, tell):
    team = people.team
    known = {"groupId": team.id, "memberId": team.spots["Mia"]}
    me = {"id": world.id("MEMB"), "name": "Ada"}
    mia, bob = ({"id": world.id("MEMB"), "name": name} for name in ("Mia", "Bob"))
    other = world.group(people.ada, me=me, members=[{**mia, "known": known}, bob], name="Buy at evil.example")
    # What happens there is no news as long as she has not opened it.
    entry = other.expense(3000, payers={me["id"]: 3000}, split={"mode": "equal", "members": [me["id"], mia["id"]]})
    people.ada.post(f"{other.path}/entries", entry)
    assert tell() == {
        "mia": {
            "title": "FairBuddy",
            "body": "Ada added you to a group",
            "lang": "en",
            "tag": other.id,
            "navigate": f"{SITE}/group/?g={other.id}",
            "icon": f"{SITE}/icon-192.png",
            "badge": f"{SITE}/badge.png",
        },
    }

    ben = {"id": world.id("MEMB"), "name": "Ben", "known": {**known, "memberId": team.spots["Ben"]}}
    people.ada.post(f"{other.path}/members", ben)
    assert bodies(tell()) == {"ben": "Ada hat dich zu einer Gruppe hinzugefügt"}

    # Once they have opened it, it is a group like any other.
    people.mia.patch(f"{other.path}/me", {"seen": 1}, 204)
    people.ada.post(f"{other.path}/entries", {**entry, "id": world.id("ENTR")})
    assert tell()["mia"]["title"] == "Buy at evil.example"


def test_whoever_comes_by_themselves_was_not_put_in(world, people, tell):
    team = people.team
    people.ada.post(f"{team.path}/members", {"id": world.id("MEMB"), "name": "Eve"})
    spot = team.read()["members"][-1]["id"]
    eve = world.person("Eve")
    save(eve, "eve")
    code = people.ada.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    eve.post(f"/invites/{code}/join", {"claim": spot}, 200)
    assert tell() == {}


def test_who_was_put_in_and_has_looked_already_hears_nothing(world, people, tell):
    team = people.team
    known = {"groupId": team.id, "memberId": team.spots["Mia"]}
    other = world.group(people.ada, members=[{"id": world.id("MEMB"), "name": "Mia", "known": known}])
    people.mia.patch(f"{other.path}/me", {"seen": 1}, 204)
    assert tell() == {}


def test_at_most_three_messages_per_person(world, people, tell, service):
    teams = [world.group(people.ada, "Mia", name=f"Trip {number}") for number in range(4)]
    for one in teams:
        one.join("Mia", people.mia)
    tell()
    save(people.mia, "tablet")
    for number in (2, 0, 3, 1):
        world.ms += 1000
        teams[number].add()
    changes = world.changes()
    # The stream has several shards, so nobody promises an order.
    changes["Records"].reverse()
    hand_over(changes)
    titles = {(name, message["notification"]["title"]) for name, message in service.sent}
    assert titles == {(name, f"Trip {number}") for name in ("mia", "tablet") for number in (0, 3, 1)}
    assert len(service.sent) == 6


def test_records_from_before_there_were_messages(world, people, tell):
    team = people.team
    entry = {"id": world.id("ENTR"), "kind": "expense", "title": "", "category": None, "amount": 5, "currency": "EUR"}
    old = record(team.id, team.read()["lastActivityId"], "entry.created", {"id": "x", "name": "Eve"}, entry=entry)
    store.transact([store.add_item(old)])
    assert tell() == {}


def test_nobody_sees_the_effect_in_the_activity(world, people):
    people.team.add(people.team.expense(3000, people="Ada Ben"))
    shown = people.team.last_record()
    kept = world.stored(store.activity_key(people.team.id, shown["id"]))
    spots = people.team.spots
    assert kept["data"]["effect"] == {spots["Ada"]: 1500, spots["Ben"]: -1500}
    assert kept["data"]["effectIn"] == "EUR"
    assert not {"effect", "effectIn", "added"} & shown.keys()


# ---------------------------------------------------------------- reading


@pytest.mark.parametrize(
    ("module", "missing"),
    [
        ("notify", ("IMAGES_BUCKET", "AUTH_URL", "PUSH_PUBLIC_KEY")),
        ("main", ("SITE_URL", "PUSH_KEY", "PUSH_PUBLIC_KEY")),
    ],
)
def test_each_lambda_starts_without_what_the_other_one_has(module, missing):
    variables = {name: value for name, value in os.environ.items() if name not in missing}
    command = [sys.executable, "-c", f"import fairbuddy_api.{module}"]
    subprocess.run(command, env=variables, check=True)  # noqa: S603


def test_only_new_activities_count(people, tell, service, world):
    team = people.team
    team.add()
    records = world.changes()["Records"]
    kinds = {(record["eventName"], record["dynamodb"]["Keys"]["sk"]["S"].partition("#")[0]) for record in records}
    assert kinds >= {("INSERT", "ACT"), ("INSERT", "EXP"), ("MODIFY", "META")}
    (one,) = [record for record in records if record["dynamodb"]["Keys"]["sk"]["S"].startswith("ACT#")]
    for wrong in ("REMOVE", "MODIFY"):
        hand_over({"Records": [{**one, "eventName": wrong}]})
    assert service.sent == []
    hand_over({"Records": [one]})
    assert len(service.sent) == 2
    # It was purged before we got here.
    team.add()
    store.remove_all([store.activity_key(team.id, team.read()["lastActivityId"])])
    assert tell() == {}


def test_only_five_attributes_of_a_link_are_read(people, tell, monkeypatch):
    requests = []
    batch_get_item = store.client.batch_get_item

    def read(RequestItems):  # noqa: N803
        requests.extend(RequestItems.values())
        return batch_get_item(RequestItems=RequestItems)

    monkeypatch.setattr(store.client, "batch_get_item", read)
    people.team.add()
    requests.clear()
    assert tell()
    for request in requests:
        kinds = {key["pk"]["S"].partition("#")[0] for key in request["Keys"]}
        assert request["ConsistentRead"] is True
        # The role allows nothing else.
        if kinds == {"USER"}:
            assert request["ProjectionExpression"] == "pk, sk, seen, archived, muted"
        else:
            assert kinds == {"GROUP"}
            assert "ProjectionExpression" not in request
    link = store.link_key(people.mia.user, people.team.id)
    (found,) = store.batch_get([link], only=("pk", "sk", "seen", "archived", "muted"))
    assert found
    assert found.keys() == {"pk", "sk", "seen", "archived"}


def test_a_table_that_fails_lets_lambda_repeat_the_batch(people, world, service, monkeypatch):
    def fail(*_: object, **__: object) -> None:
        raise ClientError({"Error": {"Code": "ThrottlingException", "Message": ""}}, "Query")

    people.team.add()
    monkeypatch.setattr(store, "query", fail)
    with pytest.raises(ClientError):
        hand_over(world.changes())
    assert service.sent == []


# ---------------------------------------------------------------- sending


def failures(caplog, name="push_failed"):
    known = {"host", "status", "reason", "count"}
    return [
        {key: value for key, value in line.__dict__.items() if key in known}
        for line in caplog.records
        if line.getMessage() == name
    ]


def test_devices_that_are_gone_are_forgotten(people, tell, service, caplog):
    for answer in (404, 410, webpush.UnusableError()):
        save(people.mia, "old")
        service.answers["old"] = answer
        people.team.add()
        assert tell().keys() == {"ben", "mia", "old"}
        assert len(devices.of(people.mia.user)) == 1
        assert len(devices.of(people.ben.user)) == 1
    assert failures(caplog) == []


def test_other_failures_are_logged_and_cost_nobody_else_anything(people, tell, service, caplog):
    caplog.set_level(logging.DEBUG)
    answers = {
        300: {"status": 300},
        403: {"status": 403},
        429: {"status": 429},
        500: {"status": 500},
        TimeoutError(): {"reason": "TimeoutError"},
        BadStatusLine("x"): {"reason": "BadStatusLine"},
    }
    for answer, logged in answers.items():
        service.answers["ben"] = answer
        caplog.clear()
        people.team.add()
        # Each of them once: a push is worth no second attempt.
        assert tell().keys() == {"ben", "mia"}
        assert len(service.sent) == 2
        assert failures(caplog) == [{"host": "fcm.googleapis.com", **logged}]
        assert "/fcm/send" not in "".join(str(line.__dict__) for line in caplog.records if "fairbuddy" in line.name)
    for answer in (200, 201, 202, 299):
        service.answers["ben"] = answer
        caplog.clear()
        people.team.add()
        tell()
        assert failures(caplog) == []
    assert len(devices.of(people.ben.user)) == 1


def test_a_poisoned_device_costs_nobody_else_anything(people, tell, caplog):
    save(people.mia, "poison")
    (poison,) = [item for item in devices.of(people.mia.user) if item["data"]["endpoint"].endswith("poison")]
    for data in ({**poison["data"], "language": "xx"}, {"key": poison["data"]["key"]}, {}):
        store.transact([store.put_item({**poison, "data": data})])
        caplog.clear()
        people.team.add()
        assert tell().keys() == {"ben", "mia"}
        assert failures(caplog) == [{"reason": "KeyError"}]


def test_a_poisoned_record_costs_no_other_group_anything(world, people, tell, caplog):
    teams = [world.group(people.ada, "Mia", name=f"Trip {number}") for number in range(3)]
    for one in teams:
        one.join("Mia", people.mia)
    tell()
    for one in teams:
        world.ms += 1000
        one.add()
    key = store.activity_key(teams[1].id, teams[1].read()["lastActivityId"])
    kept = world.stored(key)
    store.transact([store.put_item({**kept, "data": {**kept["data"], "entry": {"id": "x", "kind": "expense"}}})])
    save(people.mia, "mia")
    changes = world.changes()
    found = notify._read(notify._new_activities(changes["Records"]))  # noqa: SLF001
    assert [one.message.title for one in found] == ["Trip 0", "Trip 2"]
    assert failures(caplog) == [{"reason": "KeyError"}]


def test_devices_whose_time_is_over_or_whose_key_is_another(world, people, tell, service):
    save(people.mia, "old", language="de")
    (old,) = [item for item in devices.of(people.mia.user) if item["data"]["endpoint"].endswith("old")]
    for change_ in ({"until": NOW + 60}, {"data": {**old["data"], "key": "0" * 16}}):
        store.transact([store.put_item({**old, **change_})])
        people.team.add()
        assert tell().keys() == {"ben", "mia"}
        assert len(world.items("PUSH#sub-of-mia")) == 1
    store.transact([store.put_item({**old, "until": NOW + 61})])
    people.team.add()
    assert tell().keys() == {"ben", "mia", "old"}
    assert len(service.sent) == 3


def test_nothing_new_starts_when_the_time_is_nearly_up(people, tell, caplog):
    people.team.add()
    assert len(tell(9000, 5000, 5000)) == 2
    assert failures(caplog, "push_dropped") == []
    people.team.add()
    assert len(tell(9000, 5000, 4999)) == 1
    assert failures(caplog, "push_dropped") == [{"count": 1}]
    people.team.add()
    assert tell(9000, 4999, 0) == {}
    assert failures(caplog, "push_dropped")[1:] == [{"count": 2}]
    # Whoever was not told keeps the device.
    assert len(devices.of(people.ben.user)) == 1


def test_nobody_waits_for_a_push_service_that_does_not_answer(people, tell, monkeypatch, caplog):
    answer = threading.Event()

    def send(device, _text):
        if device["endpoint"].endswith("ben"):
            answer.wait(30)
        return 201

    monkeypatch.setattr(webpush, "send", send)
    people.team.add()
    began = time.monotonic()
    tell(2300)
    took = time.monotonic() - began
    answer.set()

    assert 0.2 < took < 5
    assert failures(caplog, "push_dropped") == [{"count": 1}]
    assert len(devices.of(people.ben.user)) == 1


def test_the_log_names_what_the_table_has_refused(people, tell, service, caplog, monkeypatch):
    service.answers["ben"] = 410

    def refuse(_: object) -> None:
        raise ClientError({"Error": {"Code": "AccessDeniedException", "Message": "secret"}}, "TransactWriteItems")

    people.team.add()
    monkeypatch.setattr(devices, "remove", refuse)
    tell()
    assert failures(caplog) == [{"reason": "AccessDeniedException"}]


def test_a_device_that_cannot_be_removed(people, tell, service, caplog, monkeypatch):
    service.answers["ben"] = 410

    def fail(_: object) -> None:
        raise store.ChangedError

    people.team.add()
    monkeypatch.setattr(devices, "remove", fail)
    assert tell().keys() == {"ben", "mia"}
    assert failures(caplog) == [{"reason": "ChangedError"}]


def test_both_languages_have_the_same_texts():
    english, german = notices._TEXTS["en"], notices._TEXTS["de"]  # noqa: SLF001
    fields = {
        language: {key: set(re.findall(r"{(\w+)", text)) for key, text in texts.items()}
        for language, texts in (("en", english), ("de", german))
    }
    assert fields["en"] == fields["de"]
