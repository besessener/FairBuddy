"""Profiles, payment details and the end of an account."""
# ruff: noqa: PLR2004

import pytest
from botocore.exceptions import ClientError, ReadTimeoutError
from fairbuddy_api import clock, profile, store
from fairbuddy_api.errors import ApiError, Refusal

NOTHING = {"paypal": None, "bank": None, "other": None}
BANK = {"name": "Ada Example", "iban": "DE89 3704 0044 0532 0130 00", "bic": None}


def test_the_first_visit(world):
    assert world.account("Ada").get("/home") == {"profile": None, "groups": [], "deletedGroups": []}


def test_a_new_avatar_shows_in_every_group(world, team):
    ben = team.join("Ben")
    other = world.group(ben)
    ben.patch(f"{team.path}/members/{team.spots['Ben']}", {"name": "Benny"})
    new = {"name": "Benjamin", "emoji": "🐻", "color": "lime", "currency": "CHF", "hidden": ["x"]}
    assert ben.put("/me", new) == {**new, "imageId": None}
    assert ben.get("/home")["profile"] == {**new, "imageId": None}
    spot = team.member("Ben")
    assert (spot["name"], spot["emoji"], spot["color"]) == ("Benny", "🐻", "lime")
    assert ben.get(other.path)["group"]["members"][0]["name"] == "Ada"
    ben.patch(f"{other.path}/members/{other.spots['Ada']}", {"name": "Benjamin"})
    version = ben.get(other.path)["group"]["version"]
    ben.put("/me", {**new, "name": "Ben"})
    group = ben.get(other.path)["group"]
    assert (group["members"][0]["name"], group["version"]) == ("Ben", version + 1)
    assert team.member("Ben")["name"] == "Benny"


def test_only_what_changed_is_written(world, team):
    before = world.dump()
    mine = team.owner.get("/home")["profile"]
    team.owner.put("/me", mine)
    assert world.dump() == before
    team.owner.put("/me", {**mine, "hidden": ["a"]})
    assert team.read()["revision"] == 1


def test_a_group_that_i_leave_at_this_moment(world, team):
    ben = team.join("Ben")
    new = {"name": "Benjamin", "emoji": "🐻", "color": "lime", "currency": "EUR", "hidden": []}
    world.meanwhile(lambda: ben.delete(f"{team.path}/members/{team.spots['Ben']}", 204))
    assert ben.put("/me", new)["emoji"] == "🐻"


def test_a_new_name_that_broke_off_can_be_repeated(world, team, monkeypatch):
    """The profile is saved after the groups, so the old name is still known."""
    other, write, left = world.group(team.owner), store.transact, [None]
    mine = team.owner.get("/home")["profile"]

    def refuse_second(actions: list[store.Action]) -> None:
        if not left:
            raise ApiError(Refusal.BUSY)
        left.pop()
        write(actions)

    monkeypatch.setattr(store, "transact", refuse_second)
    assert team.owner.call("PUT", "/me", {**mine, "name": "Eva"}).code == "busy"
    monkeypatch.setattr(store, "transact", write)
    assert team.owner.get("/home")["profile"] == mine
    assert {team.member("Ada")["name"], other.member("Ada")["name"]} == {"Ada", "Eva"}
    team.owner.put("/me", {**mine, "name": "Eva"})
    assert (team.member("Ada")["name"], other.member("Ada")["name"]) == ("Eva", "Eva")


@pytest.mark.parametrize(
    ("changes", "fields"),
    [
        ({"name": ""}, {"name": "required"}),
        ({"name": "x" * 41}, {"name": "length"}),
        ({"currency": "XXX"}, {"currency": "format"}),
        ({"hidden": ["x"] * 501}, {"hidden": "length"}),
        ({"hidden": ["x" * 81]}, {"hidden.0": "length"}),
        ({"hidden": [1]}, {"hidden.0": "type"}),
    ],
)
def test_invalid_profiles(ada, changes, fields):
    good = {"name": "Ada", "emoji": "🦊", "color": "sky", "currency": "EUR", "hidden": ["y" * 80] * 500}
    assert ada.call("PUT", "/me", good).status == 200
    assert ada.call("PUT", "/me", {**good, **changes}).fields == fields


# ---------------------------------------------------------------- payment details


def test_changed_means_there_was_something_else_before(world, ada):
    path = "/me/payment-details"
    assert ada.get(path) == NOTHING
    first = ada.put(path, {**NOTHING, "paypal": {"handle": "AdaExample"}})
    assert first == {**NOTHING, "paypal": {"handle": "AdaExample", "updatedAt": clock.now(), "changed": False}}
    before = world.dump()
    world.pass_days(1)
    assert ada.put(path, {**NOTHING, "paypal": {"handle": "AdaExample"}}) == first
    assert world.dump() == before
    second = ada.put(path, {"paypal": {"handle": "AdaOther"}, "bank": BANK, "other": {"text": "Cash"}})
    assert (second["paypal"]["changed"], second["paypal"]["updatedAt"]) == (True, clock.now())
    assert second["bank"] == {**BANK, "iban": "DE89370400440532013000", "updatedAt": clock.now(), "changed": True}
    ada.put(path, NOTHING)
    assert ada.get(path) == NOTHING
    third = ada.put(path, {**NOTHING, "paypal": {"handle": "AdaExample"}, "bank": BANK})
    assert (third["paypal"]["changed"], third["bank"]["changed"]) == (True, True)
    assert ada.get(path) == third


def test_another_way_to_get_paid_is_a_change_too(ada):
    """Whoever holds the phone of somebody could add their own PayPal name beside the bank account."""
    path = "/me/payment-details"
    first = ada.put(path, {**NOTHING, "paypal": {"handle": "AdaExample"}, "bank": BANK})
    assert (first["paypal"]["changed"], first["bank"]["changed"]) == (False, False)
    second = ada.put(path, {"paypal": {"handle": "AdaExample"}, "bank": BANK, "other": {"text": "Cash"}})
    assert second == {**first, "other": {"text": "Cash", "updatedAt": clock.now(), "changed": True}}


@pytest.mark.parametrize(
    ("details", "fields"),
    [
        ({"paypal": {"handle": "a/b"}}, {"paypal.handle": "format"}),
        ({"paypal": {"handle": ""}}, {"paypal.handle": "format"}),
        ({"bank": {**BANK, "iban": "DE00370400440532013000"}}, {"bank.iban": "iban_checksum"}),
        ({"bank": {**BANK, "iban": "GB82 WEST 1234 5698 7654 32"}}, {"bank.bic": "bic_required"}),
        ({"bank": {**BANK, "iban": "XX8200000000"}}, {"bank.iban": "iban_country"}),
        ({"bank": {**BANK, "bic": "nope"}}, {"bank.bic": "format"}),
        ({"other": {"text": "see www.example.com"}}, {"other.text": "characters"}),
        ({"other": "text"}, {"other": "type"}),
    ],
)
def test_invalid_payment_details(world, ada, details, fields):
    before = world.dump()
    answer = ada.call("PUT", "/me/payment-details", {**NOTHING, **details})
    assert (answer.status, answer.fields) == (422, fields)
    assert world.dump() == before


def test_a_british_account_with_bic(ada):
    bank = {"name": "Ada Example", "iban": "GB82 WEST 1234 5698 7654 32", "bic": "WESTGB2L"}
    assert ada.put("/me/payment-details", {**NOTHING, "bank": bank})["bank"]["bic"] == "WESTGB2L"


def test_who_sees_how_somebody_gets_paid(team):
    ben, mia = team.join("Ben"), team.join("Mia")
    team.owner.put("/me/payment-details", {**NOTHING, "paypal": {"handle": "AdaExample"}})
    path = f"{team.path}/members/{team.spots['Ada']}/payment-details"
    team.add(team.payment("Ada", "Ben", 500))
    assert ben.get(path)["paypal"]["handle"] == "AdaExample"
    assert ben.get(path).keys() == NOTHING.keys()
    for person, member in ((mia, "Ada"), (team.owner, "Ada"), (team.owner, "Ben"), (ben, "Ben"), (ben, "Mia")):
        answer = person.call("GET", f"{team.path}/members/{team.spots[member]}/payment-details")
        assert (answer.status, answer.code) == (403, "not_owing")


def test_nobody_sees_details_in_a_group_that_the_person_has_not_opened(world, team):
    """Otherwise anybody could put me into a new group, owe me a cent, look, and remove the group again."""
    ben = team.join("Ben")
    ben.put("/me/payment-details", {**NOTHING, "paypal": {"handle": "BenExample"}})
    other = world.group(team.owner)
    other.spots["Ben"] = world.id("MEMB")
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    other.owner.post(f"{other.path}/members", {"id": other.spots["Ben"], "name": "Ben", "known": known})
    path = f"{other.path}/members/{other.spots['Ben']}/payment-details"
    assert other.owner.call("GET", path).code == "not_owing"
    other.add(other.expense(1, payer="Ben", people="Ada"))
    answer = other.owner.call("GET", path)
    assert (answer.status, answer.code) == (403, "not_opened")
    ben.get("/home")
    ben.patch(f"{other.path}/me", {"pinned": True, "seen": 0}, 204)
    assert other.owner.call("GET", path).code == "not_opened"
    ben.patch(f"{other.path}/me", {"seen": 1}, 204)
    assert other.owner.get(path)["paypal"]["handle"] == "BenExample"


def test_whoever_does_something_in_a_group_has_opened_it(world, team):
    ben = team.join("Ben")
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    group = {"id": world.id("GRQP"), "name": "Flat", "emoji": "🏠", "color": "sky", "currency": "EUR"}
    mine, theirs = world.id("MEMB"), world.id("MEMB")
    people = {"me": {"id": mine, "name": "Ada"}, "members": [{"id": theirs, "name": "Ben", "known": known}]}
    team.owner.post("/groups", {**group, **people})
    other = type(team)(world, team.owner, f"/groups/{group['id']}", group["id"], {"Ada": mine, "Ben": theirs})
    path = f"{other.path}/members/{theirs}/payment-details"
    other.add(other.expense(100, payer="Ben", people="Ada"))
    assert team.owner.call("GET", path).code == "not_opened"
    other.add(other.expense(100, payer="Ben", people="Ada"), by=ben)
    assert team.owner.get(path) == NOTHING


def test_open_spots_never_have_details(world, team):
    ben = team.join("Ben")
    team.add(team.payment("Mia", "Ben", 500))
    assert ben.get(f"{team.path}/members/{team.spots['Mia']}/payment-details") == NOTHING
    answer = ben.call("GET", f"{team.path}/members/{world.id('MEMB')}/payment-details")
    assert answer.code == "not_found"


# ---------------------------------------------------------------- deleting the account


def test_what_is_left_of_a_deleted_account(world, team, sign_in_deleted):
    ben = team.join("Ben")
    team.add()
    alone = world.group(ben)
    ben.put("/me/payment-details", {**NOTHING, "paypal": {"handle": "BenExample"}})
    ben.delete("/me", 204)
    assert sign_in_deleted == ["token-of-sub-of-ben"]
    assert world.items(f"USER#{ben.user}") == [f"USER#{ben.user} PROFILE"]
    assert "BenExample" not in str(world.dump())
    assert "🦊" not in str(world.stored(store.profile_key(ben.user)))
    spot = team.member("Ben")
    assert (spot["name"], spot["account"], spot["balance"]) == ("Ben", False, -1000)
    assert world.stored(store.header_key(alone.id))["gsi1pk"] == "DUE"


def test_a_deleted_account_can_do_nothing(world, team, sign_in_deleted):
    ben = team.join("Ben")
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    ben.delete("/me", 204)
    before = world.dump()
    good = {"name": "Ben", "emoji": "🦊", "color": "sky", "currency": "EUR", "hidden": []}
    group = {**good, "id": world.id("GRQP"), "me": {"id": world.id("MEMB"), "name": "Ben"}, "members": []}
    del group["hidden"]
    for method, path, sent in (
        ("GET", "/home", None),
        ("GET", "/activity", None),
        ("PUT", "/me", good),
        ("POST", "/me/images", None),
        ("PUT", "/me/image", {"imageId": world.id("FMAG")}),
        ("DELETE", "/me/image", None),
        ("GET", "/me/payment-details", None),
        ("PUT", "/me/payment-details", NOTHING),
        ("POST", "/groups", group),
        ("GET", f"/invites/{code}", None),
        ("POST", f"/invites/{code}/join", {"claim": team.spots["Mia"]}),
    ):
        answer = ben.call(method, path, sent)
        assert (answer.status, answer.code) == (410, "account_deleted"), path
    assert ben.call("GET", "/faces", ids=world.id("FMAG")).code == "account_deleted"
    assert ben.call("GET", team.path).code == "not_found"
    assert world.dump() == before
    ben.delete("/me", 204)
    assert len(sign_in_deleted) == 2


@pytest.mark.parametrize("path", ["/groups", "/join", "/me", "/me/payment-details"])
@pytest.mark.usefixtures("sign_in_deleted")
def test_deleting_the_account_wins_every_race(world, team, path):
    eve = world.person("Eve")
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    good = {"name": "Eva", "emoji": "🦊", "color": "sky", "currency": "EUR"}
    group = {**good, "id": world.id("GRQP"), "me": {"id": world.id("MEMB"), "name": "Eve"}, "members": []}
    method, target, sent = {
        "/groups": ("POST", path, group),
        "/join": ("POST", f"/invites/{code}/join", {"claim": team.spots["Ben"]}),
        "/me": ("PUT", path, {**good, "hidden": []}),
        "/me/payment-details": ("PUT", path, {**NOTHING, "paypal": {"handle": "Eve"}}),
    }[path]
    world.meanwhile(lambda: eve.delete("/me", 204))
    assert eve.call(method, target, sent).code == "account_deleted"
    assert world.items(f"USER#{eve.user}") == [f"USER#{eve.user} PROFILE"]
    assert team.member("Ben")["account"] is False


@pytest.mark.usefixtures("sign_in_deleted")
def test_nobody_can_add_a_deleted_account(world, team):
    ben = team.join("Ben")
    other = world.group(team.owner)
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    mark = store.new_item(store.profile_key(ben.user), deleted=True)
    store.transact([store.put_item(mark)])  # The first step of deleting an account.
    member = {"id": world.id("MEMB"), "name": "Ben", "known": known}
    assert team.owner.call("POST", f"{other.path}/members", member).fields == {"known": "known_person"}
    ben.delete("/me", 204)
    assert not world.items(f"USER#{ben.user} GROUP#")


def test_the_step_that_failed_can_be_repeated(world, team, sign_in_deleted, monkeypatch):
    ben = team.join("Ben")
    forget = profile.members.forget_account

    def fail(*_: object) -> None:
        raise ClientError({"Error": {"Code": "InternalServerError", "Message": ""}}, "TransactWriteItems")

    monkeypatch.setattr(profile.members, "forget_account", fail)
    assert ben.call("DELETE", "/me").status == 503
    assert ben.call("GET", "/home").code == "account_deleted"
    assert team.member("Ben")["account"] is True
    monkeypatch.setattr(profile.members, "forget_account", forget)
    ben.delete("/me", 204)
    assert ben.user not in str(world.stored(store.header_key(team.id)))
    assert sign_in_deleted


@pytest.mark.usefixtures("sign_in_deleted")
def test_a_group_that_is_deleted_forgets_the_account_too(world, team):
    ben = team.join("Ben")
    team.owner.delete(team.path, 204, version=team.read()["version"])
    ben.delete("/me", 204)
    assert ben.user not in str(world.stored(store.header_key(team.id)))
    assert team.owner.post(f"{team.path}/restore", status=200)["members"][1]["name"] == "Mia"
    team.owner.delete(team.path, 204, version=team.read()["version"])
    team.owner.delete("/me", 204)
    assert store.purge_day(world.stored(store.header_key(team.id))) == "2026-06-14"


@pytest.mark.usefixtures("sign_in_deleted")
def test_a_link_without_a_group(world, team):
    ben = team.join("Ben")
    store.transact([store.remove_item(store.header_key(team.id))])
    assert ben.get("/home")["groups"] == []
    ben.delete("/me", 204)
    assert not world.items(f"USER#{ben.user} GROUP#")


@pytest.fixture
def refuse(monkeypatch, sign_in_deleted):  # noqa: ARG001
    """Return a function that lets one operation of Cognito fail, without a name because it does not answer."""

    def start(operation: str, failure: str | None) -> None:
        call = profile.aws.client

        def client(service: str, *args: str, **options: object) -> object:
            cognito = call(service, *args, **options)
            error = (
                getattr(cognito.exceptions, failure)({"Error": {"Code": failure, "Message": ""}}, operation)
                if failure
                else ReadTimeoutError(endpoint_url="x")
            )

            def fail(**_: object) -> None:
                raise error

            setattr(cognito, operation, fail)
            return cognito

        monkeypatch.setattr(profile.aws, "client", client)

    return start


@pytest.mark.parametrize(
    ("failure", "status"),
    [("UserNotFoundException", 204), ("NotAuthorizedException", 503), (None, 503)],
)
def test_when_cognito_says_no(world, ada, refuse, failure, status):
    refuse("delete_user", failure)
    answer = ada.call("DELETE", "/me")
    assert answer.status == status
    assert world.items() == [f"USER#{ada.user} PROFILE"]


@pytest.mark.parametrize(("failure", "code"), [("NotAuthorizedException", "unauthorized"), (None, "busy")])
def test_nothing_is_gone_when_cognito_does_not_know_the_token(world, team, refuse, failure, code):
    before = world.dump()
    refuse("get_user", failure)
    assert team.owner.call("DELETE", "/me").code == code
    assert world.dump() == before


def test_an_attempt_that_got_as_far_as_the_sign_in_can_be_repeated(world, ada, refuse):
    refuse("get_user", "UserNotFoundException")
    ada.delete("/me", 204)
    assert world.items() == [f"USER#{ada.user} PROFILE"]
