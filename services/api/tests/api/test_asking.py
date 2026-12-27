"""People without an invitation ask for an account, and the owner of the site lets them in."""
# ruff: noqa: PLR2004

import json
import logging
import re

import pytest
from botocore.exceptions import ClientError, ConnectTimeoutError, ReadTimeoutError
from fairbuddy_api import accounts, clock, store

from services.api.local.cognito import CODE, START_PASSWORD

from .conftest import Person

EVE = {"email": "eve@example.com", "name": "Eve"}
NOBODY = Person(None)
PASSWORD = {"AuthFlow": "USER_PASSWORD_AUTH", "ClientId": "c"}


def ask(status=202, **changes):
    return NOBODY.post("/public/access", {**EVE, **changes}, status)


def code_in(mail):
    (code,) = re.findall(r"^http://localhost:4173/FairBuddy/allow/#([\w-]{22})$", mail["text"], re.MULTILINE)
    return code


@pytest.fixture
def path(site):
    """Return the address behind the link that the owner gets."""
    assert ask() == {}
    (mail,) = site.mails()
    return f"/public/access/{code_in(mail)}"


def tried(site):
    return [request for operation, request in site.calls if operation == "AdminCreateUser"]


def created(site):
    return [request for request in tried(site) if "MessageAction" not in request]


def refused(answer):
    return answer.status, answer.code


def test_where_everybody_may_sign_up_nobody_asks(site):
    site.limit(None)
    assert NOBODY.get("/public/access") == {"limit": None, "isFull": False}
    code = "/public/access/" + "x" * 22
    for answer in (
        NOBODY.call("POST", "/public/access", EVE),
        NOBODY.call("GET", code),
        NOBODY.call("POST", code),
    ):
        assert refused(answer) == (404, "not_found")
    assert (site.calls, site.mails()) == ([], [])


def test_whether_there_is_room(site):
    site.fill(99)
    assert NOBODY.get("/public/access") == {"limit": 100, "isFull": False}
    for most in (99, 98):
        site.limit(most)
        assert NOBODY.get("/public/access") == {"limit": most, "isFull": True}
    # Looking tells the owner nothing.
    assert site.mails() == []


def test_from_the_question_to_the_first_sign_in(world, site):
    assert ask(email=" Eve@Example.com ", name=" Eve ") == {}
    (mail,) = site.mails()
    assert mail["subject"].isascii()
    assert len(mail["subject"]) < 100
    assert "eve@example.com" not in mail["subject"]
    assert "address: eve@example.com\n" in mail["text"]
    path = f"/public/access/{code_in(mail)}"
    before = world.dump()
    for _ in range(2):
        assert NOBODY.get(path) == EVE
    assert (world.dump(), tried(site)) == (before, [])

    assert NOBODY.post(path, status=200) == {"sent": True}
    who = {"UserPoolId": "eu-central-1_local", "Username": "eve@example.com", "DesiredDeliveryMediums": ["EMAIL"]}
    assert tried(site) == [
        {**who, "MessageAction": "RESEND"},
        {
            **who,
            "UserAttributes": [
                {"Name": "email", "Value": "eve@example.com"},
                {"Name": "email_verified", "Value": "true"},
            ],
        },
    ]
    given = {"USERNAME": "eve@example.com", "PASSWORD": START_PASSWORD}
    asked = site.cognito.call("InitiateAuth", {**PASSWORD, "AuthParameters": given})
    assert asked["ChallengeName"] == "NEW_PASSWORD_REQUIRED"
    assert site.mails() == []


def test_nothing_that_a_stranger_types_becomes_a_link(site):
    """Mail programs make a link of anything that looks like a web address, so the name is only on the page."""
    ask(name="FairBuddy: http://evil.example/x")
    (mail,) = site.mails()
    assert "evil" not in str(mail)
    assert re.findall(r"\S*://\S*", mail["text"]) == [f"http://localhost:4173/FairBuddy/allow/#{code_in(mail)}"]


def test_a_second_tap_finds_nothing(site, path):
    NOBODY.post(path, status=200)
    for method in ("GET", "POST"):
        assert refused(NOBODY.call(method, path)) == (404, "invite_invalid")
    assert len(created(site)) == 1


@pytest.mark.parametrize("code", ["x", "x" * 22, "x" * 23, "WARNED", "2026-06-15"])
def test_codes_that_do_not_exist(site, path, code):  # noqa: ARG001
    for method in ("GET", "POST"):
        assert refused(NOBODY.call(method, f"/public/access/{code}")) == (404, "invite_invalid")


def test_a_request_waits_for_thirty_days(world, site, path):
    """DynamoDB may remove it days later, so the time counts and not whether it is there."""
    kept = {item["until"]["N"] for item in world.dump() if item["sk"]["S"] != "MAILS"}
    assert kept == {str(clock.now_s() + 30 * 86_400)}
    world.pass_days(29.99)
    assert ask() == {}
    assert site.mails() == []
    assert NOBODY.get(path)["name"] == "Eve"
    for days in (0.01, 1):
        world.pass_days(days)
        assert refused(NOBODY.call("GET", path)) == (404, "invite_invalid")
        assert refused(NOBODY.call("POST", path)) == (404, "invite_invalid")
    ask()
    (mail,) = site.mails()
    assert code_in(mail) not in path


def test_one_email_for_each_address(world, site, path):
    before = world.dump()
    assert ask(email="EVE@example.com", name="Somebody else") == {}
    assert (site.mails(), world.dump()) == ([], before)
    assert NOBODY.get(path)["name"] == "Eve"


def test_after_the_answer_an_address_may_ask_again(site, path):
    NOBODY.post(path, status=200)
    ask()
    assert len(site.mails()) == 1


def test_two_questions_at_the_same_moment(world, site):
    world.meanwhile(ask)
    assert ask() == {}
    assert len(site.mails()) == 1


def test_two_people_at_the_same_moment(world, site):
    world.meanwhile(lambda: ask(email="ben@example.com"))
    ask()
    assert len(site.mails()) == 2
    assert world.stored(store.mails_key("2026-06-15"))["sent"] == 2


def test_many_people_at_the_same_moment(world, site):
    """However often others come first, nothing is overloaded, so nobody has to come back."""
    ask(email="ada@example.com")
    others = iter(range(3))
    world.meanwhile(lambda: ask(email=f"person.{next(others)}@example.com"), times=3)
    ask()
    # The others did not stand in the way, so only one of them had its turn.
    assert len(site.mails()) == 3
    assert world.stored(store.mails_key("2026-06-15"))["sent"] == 3


def test_somebody_else_sends_the_last_email_of_the_day(world, site):
    for k in range(19):
        ask(email=f"person.{k}@example.com")
    world.meanwhile(lambda: ask(email="ben@example.com"))
    assert refused(NOBODY.call("POST", "/public/access", EVE)) == (429, "too_many")
    assert len(site.mails()) == 20


def test_strangers_cannot_fill_the_mailbox_of_the_owner(world, site):
    for k in range(20):
        ask(email=f"person.{k}@example.com")
    assert len(site.mails()) == 20
    # The answer must not tell an address that has asked from a new one.
    for email in ("person.0@example.com", "eve@example.com"):
        assert refused(NOBODY.call("POST", "/public/access", {**EVE, "email": email})) == (429, "too_many")
    assert site.mails() == []
    assert world.stored(store.mails_key("2026-06-15"))["until"] == clock.now_s() + 2 * 86_400
    world.pass_days(0.5)
    ask()
    assert len(site.mails()) == 1


def test_who_has_an_account_gets_the_same_answer(site):
    site.cognito.call("AdminCreateUser", {"Username": EVE["email"]})
    assert ask() == {}
    assert len(site.mails()) == 1


@pytest.mark.parametrize(
    ("failure", "status", "code"),
    [
        (ReadTimeoutError(endpoint_url="x"), 503, "busy"),
        (ClientError({"Error": {"Code": "AuthorizationError", "Message": "x"}}, "Publish"), 500, "internal"),
    ],
)
def test_when_the_owner_cannot_be_told(world, site, failure, status, code):
    site.failing["Publish"] = failure
    assert refused(NOBODY.call("POST", "/public/access", EVE)) == (status, code)
    assert world.items() == ["ACCESS#2026-06-15 MAILS"]
    site.failing.clear()
    ask()
    assert len(site.mails()) == 1


def test_when_the_site_is_full(world, site, path):
    site.limit(1)
    site.fill(1)
    before = world.items("ACCESS#2")
    assert refused(NOBODY.call("POST", "/public/access", {**EVE, "email": "ben@example.com"})) == (409, "limit_reached")
    assert NOBODY.get(path) == EVE
    assert refused(NOBODY.call("POST", path)) == (409, "limit_reached")
    assert created(site) == []
    assert [mail["subject"] for mail in site.mails()] == ["FairBuddy is getting full"]
    assert world.items("ACCESS#2") == before
    # The request still waits for more room.
    site.limit(2)
    NOBODY.post(path, status=200)
    assert len(created(site)) == 1


def test_who_has_a_place_gets_a_new_start_password_even_on_a_full_site(site, path):
    site.cognito.call("AdminCreateUser", {"Username": EVE["email"]})
    site.limit(1)
    assert NOBODY.post(path, status=200) == {"sent": True}
    assert [request["MessageAction"] for request in tried(site)] == ["RESEND"]
    assert refused(NOBODY.call("GET", path)) == (404, "invite_invalid")


@pytest.mark.parametrize("is_confirmed", [True, False])
def test_who_has_chosen_a_password_gets_no_email(site, path, is_confirmed):
    account = {"ClientId": "c", "Username": EVE["email"], "Password": "correct horse battery"}
    site.cognito.call("SignUp", account)
    if is_confirmed:
        site.cognito.call("ConfirmSignUp", {"Username": EVE["email"], "ConfirmationCode": CODE})
    site.limit(1)
    assert NOBODY.post(path, status=200) == {"sent": False}
    assert created(site) == []
    assert refused(NOBODY.call("GET", path)) == (404, "invite_invalid")


def test_two_taps_at_the_same_moment(site, path, monkeypatch):
    """The first one has made the account after the second one looked for it."""
    count = accounts.is_full_or_warn

    def tap_again(pool):
        monkeypatch.setattr(accounts, "is_full_or_warn", count)
        assert NOBODY.post(path, status=200) == {"sent": True}
        return count(pool)

    monkeypatch.setattr(accounts, "is_full_or_warn", tap_again)
    assert NOBODY.post(path, status=200) == {"sent": True}
    assert len(created(site)) == 2
    assert refused(NOBODY.call("GET", path)) == (404, "invite_invalid")


@pytest.mark.parametrize(
    ("failure", "status", "code"),
    [
        ("LimitExceededException", 503, "busy"),
        ("CodeDeliveryFailureException", 503, "busy"),
        ("TooManyRequestsException", 503, "busy"),
        ("InvalidParameterException", 500, "internal"),
        (None, 503, "busy"),
    ],
)
def test_the_owner_can_tap_again_when_cognito_fails(site, path, failure, status, code):
    error = ClientError({"Error": {"Code": failure, "Message": "x"}}, "AdminCreateUser")
    site.failing["AdminCreateUser"] = error if failure else ConnectTimeoutError(endpoint_url="x")
    assert refused(NOBODY.call("POST", path)) == (status, code)
    # Asking twice would send two emails, and Cognito needs its time for one.
    assert site.patience["AdminCreateUser"] == (6, 1)
    site.failing.clear()
    NOBODY.post(path, status=200)
    assert len(created(site)) == 1


def test_a_tap_that_broke_off_after_the_account_was_made(site, path, monkeypatch):
    def fail(*_):
        raise ReadTimeoutError(endpoint_url="x")

    with monkeypatch.context() as patch:
        patch.setattr(store, "remove_all", fail)
        assert refused(NOBODY.call("POST", path)) == (503, "busy")
    site.limit(1)
    assert NOBODY.post(path, status=200) == {"sent": True}
    assert len(created(site)) == 1


@pytest.mark.parametrize(
    ("changes", "fields"),
    [
        ({"email": "eve"}, {"email": "format"}),
        ({"email": "evil.example/free@example.com"}, {"email": "format"}),
        ({"email": ""}, {"email": "required"}),
        ({"email": "e" * 117 + "@example.com"}, {"email": "length"}),
        ({"email": None}, {"email": "type"}),
        ({"name": " "}, {"name": "required"}),
        ({"name": "Eve\nBcc: you"}, {"name": "characters"}),
        ({"name": "e" * 41}, {"name": "length"}),
        ({"invite": "x"}, {"invite": "unknown_field"}),
    ],
)
def test_what_nobody_can_ask_with(world, site, changes, fields):
    answer = NOBODY.call("POST", "/public/access", {**EVE, **changes})
    assert (answer.status, answer.code, answer.fields) == (422, "invalid", fields)
    assert (world.items(), site.mails()) == ([], [])


def test_nothing_about_the_person_gets_into_the_log(site, path, caplog):
    caplog.set_level(logging.DEBUG)
    site.failing["AdminCreateUser"] = RuntimeError("unexpected")
    assert NOBODY.call("POST", path).code == "internal"
    site.failing["Publish"] = RuntimeError("unexpected")
    assert NOBODY.call("POST", "/public/access", {**EVE, "email": "eve.two@example.com"}).code == "internal"
    ours = [record for record in caplog.records if record.name.startswith(("service", "fairbuddy"))]
    assert len(ours) == 2
    logged = "".join(json.dumps(record.__dict__, default=str) for record in ours)
    for secret in ("Eve", "eve@", "eve.two", path.rpartition("/")[2]):
        assert secret not in logged
