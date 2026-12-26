"""The browsers that somebody wants to be told in."""
# ruff: noqa: PLR2004

import logging
import os
from hashlib import sha256

import pytest
from fairbuddy_api import devices, store
from fairbuddy_api.domain import push

from .conftest import NOON
from .test_access import DEVICE

NOW = NOON // 1000
LIFE = 90 * 86_400
SINCE = "PUSH#sub-of-ada SINCE"


def device(name="x", **changes):
    return {**DEVICE, "endpoint": f"https://fcm.googleapis.com/fcm/send/{name}", **changes}


def save(person, name="x", status=204, **changes):
    return person.expect(status, person.call("PUT", "/me/push", device(name, **changes)))


def names(person):
    return {item["data"]["endpoint"].rpartition("/")[2] for item in devices.of(person.user)}


def test_what_is_kept(world, ada):
    ada.signed_in = NOW - 1000
    assert save(ada, language="de") is None
    name = sha256(b"https://fcm.googleapis.com/fcm/send/x").hexdigest()[:32]
    assert devices.of(ada.user) == [
        {
            "pk": "PUSH#sub-of-ada",
            "sk": f"DEVICE#{name}",
            "until": NOW - 1000 + LIFE,
            "data": {
                "endpoint": "https://fcm.googleapis.com/fcm/send/x",
                "p256dh": DEVICE["p256dh"],
                "auth": DEVICE["auth"],
                "language": "de",
                "key": sha256(os.environ["PUSH_PUBLIC_KEY"].encode()).hexdigest()[:16],
                "savedAt": "2026-06-15T12:00:00Z",
            },
        },
    ]
    assert not world.items(SINCE)
    # A start page does not carry them.
    assert "fcm" not in str(ada.get("/home"))


def test_the_same_browser_again(world, ada):
    save(ada)
    world.ms += 60_000
    ada.signed_in = NOW + 60
    save(ada, language="de")
    (kept,) = devices.of(ada.user)
    assert (kept["until"], kept["data"]["language"]) == (NOW + 60 + LIFE, "de")


def test_an_eleventh_browser_replaces_the_oldest(world, ada):
    # Their sort keys are hashes, so only the time can tell the order.
    for number in range(10):
        world.ms += 1000
        save(ada, f"n{number}")
    world.ms += 1000
    save(ada, "n0")
    assert len(names(ada)) == 10
    world.ms += 1000
    save(ada, "n10")
    assert names(ada) == {"n0", *(f"n{number}" for number in range(2, 11))}


@pytest.mark.parametrize(
    ("changes", "fields"),
    [
        ({"endpoint": "http://fcm.googleapis.com/x"}, {"endpoint": "format"}),
        ({"endpoint": "https://example.com/x"}, {"endpoint": "format"}),
        ({"endpoint": "https://169.254.169.254/x"}, {"endpoint": "format"}),
        ({"p256dh": "x"}, {"p256dh": "format"}),
        ({"auth": "x"}, {"auth": "format"}),
        ({"language": "fr"}, {"language": "format"}),
        ({"language": None}, {"language": "type"}),
        ({"until": 1}, {"until": "unknown_field"}),
    ],
)
def test_wrong_browsers(world, ada, changes, fields):
    before = world.dump()
    answer = ada.call("PUT", "/me/push", device(**changes))
    assert (answer.status, answer.code, answer.fields) == (422, "invalid", fields)
    assert world.dump() == before
    assert ada.call("PUT", "/me/push", {}).fields == dict.fromkeys(DEVICE, "required")


def test_only_the_host_of_an_unknown_service_is_logged(ada, caplog):
    caplog.set_level(logging.DEBUG)
    ada.call("PUT", "/me/push", device(endpoint="https://push.example.com/secret?token=secret"))
    (line,) = [record for record in caplog.records if record.getMessage() == "push_host_refused"]
    assert line.__dict__["host"] == "push.example.com"
    assert "secret" not in "".join(str(record.__dict__) for record in caplog.records)


def test_only_with_a_profile_that_is_there(world, ada, sign_in_deleted):
    answer = world.account("Eve").call("PUT", "/me/push", DEVICE)
    assert (answer.status, answer.code) == (409, "profile_required")
    save(ada)
    ada.delete("/me/push", 204)
    save(ada)
    assert len(world.items("PUSH#")) == 2
    ada.delete("/me", 204)
    assert sign_in_deleted
    assert world.items("PUSH#") == []
    answer = ada.call("PUT", "/me/push", DEVICE)
    assert (answer.status, answer.code) == (410, "account_deleted")
    assert world.items("PUSH#") == []


def test_forgetting_all_of_them(world, ada):
    ben = world.person("Ben")
    save(ben)
    save(ada, "a")
    save(ada, "b")
    world.ms += 5999
    assert ada.delete("/me/push", 204) is None
    assert world.items("PUSH#sub-of-ada") == [SINCE]
    assert world.stored(store.Key(*SINCE.split())) == {
        "pk": "PUSH#sub-of-ada",
        "sk": "SINCE",
        "until": NOW + 5 + LIFE,
        "data": {"since": NOW + 5},
    }
    assert names(ben) == {"x"}


def test_a_session_from_before_brings_no_browser_back(world, ada):
    ada.delete("/me/push", 204)
    ada.signed_in = NOW - 1
    before = world.dump()
    answer = ada.call("PUT", "/me/push", DEVICE)
    assert (answer.status, answer.code) == (401, "unauthorized")
    assert world.dump() == before
    for signed_in in (NOW, NOW + 1):
        ada.signed_in = signed_in
        save(ada, f"{signed_in}")
    assert names(ada) == {f"{NOW}", f"{NOW + 1}"}
    # Somebody without a profile can sign out everywhere, too.
    world.account("Eve").delete("/me/push", 204)


def test_a_browser_that_comes_while_all_others_go(world, ada):
    ada.signed_in = NOW - 1
    world.meanwhile(lambda: ada.delete("/me/push", 204))
    assert ada.call("PUT", "/me/push", DEVICE).code == "unauthorized"
    assert names(ada) == set()


def test_a_browser_that_comes_while_the_account_goes(world, ada, sign_in_deleted):
    world.meanwhile(lambda: ada.delete("/me", 204))
    assert ada.call("PUT", "/me/push", DEVICE).code == "account_deleted"
    assert sign_in_deleted
    assert world.items("PUSH#") == []


def test_until_when_a_browser_is_told(world, ada):
    save(ada)
    (kept,) = devices.of(ada.user)
    key = os.environ["PUSH_PUBLIC_KEY"]
    assert devices.is_usable(kept, key)
    assert not devices.is_usable(kept, push.encode(b"another"))
    world.ms += (LIFE - 1) * 1000
    assert devices.is_usable(kept, key)
    for _ in range(2):
        world.ms += 1000
        assert not devices.is_usable(kept, key)


def test_removing_one(ada):
    save(ada, "a")
    save(ada, "b")
    (gone,) = [item for item in devices.of(ada.user) if item["data"]["endpoint"].endswith("a")]
    devices.remove(gone)
    devices.remove(gone)
    assert names(ada) == {"b"}
