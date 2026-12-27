"""What Cognito asks before it creates an account."""

import logging
from typing import cast

import pytest
from botocore.exceptions import ClientError, ReadTimeoutError
from fairbuddy_api import accounts, gate, store
from fairbuddy_api.errors import ApiError, Refusal

from services.api.local.cognito import Cognito, CognitoError

from .conftest import Context


def pass_gate(event):
    return gate.lambda_handler(event, cast("gate.LambdaContext", Context()))


@pytest.fixture
def code(team):
    return team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]


def event(code=None, source="PreSignUp_SignUp"):
    """Return what Cognito sends. Without ClientMetadata of the browser that part is missing."""
    request = {"userAttributes": {"email": "eve@example.com"}, "validationData": None}
    return {
        "version": "1",
        "triggerSource": source,
        "userPoolId": "eu-central-1_real",
        "request": {**request, **({} if code is None else {"clientMetadata": {"invite": code}})},
        "response": {"autoConfirmUser": False, "autoVerifyEmail": False, "autoVerifyPhone": False},
    }


def refusal(sent):
    with pytest.raises(gate.RefusedError) as caught:
        pass_gate(sent)
    return str(caught.value)


def test_an_invitation_opens_the_gate(site, code):
    site.fill(79)
    sent = event(code)
    assert pass_gate(sent) == event(code)
    # The gate has no setting for the pool, because the pool needs the gate first.
    assert site.calls == [("DescribeUserPool", {"UserPoolId": "eu-central-1_real"})]
    assert site.mails() == []


@pytest.mark.parametrize("wrong", [None, "", "x", "x" * 22])
def test_without_an_invitation_it_stays_closed(site, code, wrong):  # noqa: ARG001
    assert refusal(event(wrong)) == "ACCESS_INVITE"
    assert refusal({**event(), "request": {"clientMetadata": None}}) == "ACCESS_INVITE"
    assert site.calls == []


def test_invitations_that_are_over(world, site, team, code):  # noqa: ARG001
    new = team.owner.post(f"{team.path}/invite", {"reset": True}, 200)["code"]
    assert refusal(event(code)) == "ACCESS_INVITE"
    assert pass_gate(event(new))
    world.pass_days(30)
    assert refusal(event(new)) == "ACCESS_INVITE"
    new = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    assert pass_gate(event(new))
    team.owner.delete(team.path, 204, version=team.read()["version"])
    assert refusal(event(new)) == "ACCESS_INVITE"


def test_no_invitation_makes_room(site, code):
    site.limit(2)
    site.fill(1)
    assert pass_gate(event(code))
    site.limit(1)
    assert refusal(event(code)) == "ACCESS_FULL"
    # Who needs an invitation first hears of that.
    assert refusal(event("x" * 22)) == "ACCESS_INVITE"


def test_the_owner_lets_people_in_without_an_invitation(site):
    sent = event(source="PreSignUp_AdminCreateUser")
    assert pass_gate(sent) == event(source="PreSignUp_AdminCreateUser")
    assert site.calls == []


def test_the_owner_hears_once_a_week_that_it_gets_tight(world, site, code):
    site.limit(10)
    site.fill(8)
    for _ in range(2):
        assert pass_gate(event(code))
    (mail,) = site.mails()
    assert mail["subject"] == "FairBuddy is getting full"
    assert "about 8 accounts, and 10 are allowed" in mail["text"]
    assert world.stored(store.warned_key())["until"] == world.ms // 1000 + 7 * 86_400
    # DynamoDB may keep the mark for days after that.
    for days, mails in ((6.99, 0), (0.01, 1)):
        world.pass_days(days)
        assert pass_gate(event(code))
        assert len(site.mails()) == mails


def test_two_people_at_the_same_moment_cause_one_warning(site, code, monkeypatch):
    """The second one comes while the email about the first one is on its way out."""
    tell = accounts.tell_owner

    def come_too(*mail):
        monkeypatch.setattr(accounts, "tell_owner", tell)
        assert pass_gate(event(code))
        tell(*mail)

    monkeypatch.setattr(accounts, "tell_owner", come_too)
    site.limit(10)
    site.fill(9)
    assert pass_gate(event(code))
    assert len(site.mails()) == 1


def test_the_gate_has_no_time_to_wait(site, code):
    site.limit(1)
    site.fill(1)
    assert refusal(event(code)) == "ACCESS_FULL"
    assert (site.patience["DescribeUserPool"], site.patience["Publish"]) == ((1, 2), (1, 2))


@pytest.mark.parametrize(
    "failure",
    [
        ReadTimeoutError(endpoint_url="x"),
        ClientError({"Error": {"Code": "AuthorizationError", "Message": "x"}}, "Publish"),
    ],
)
def test_nobody_stays_outside_because_an_email_is_lost_and_the_next_one_goes_out(world, site, code, caplog, failure):
    site.failing["Publish"] = failure
    site.limit(10)
    site.fill(9)
    assert pass_gate(event(code))
    (record,) = [record for record in caplog.records if record.message == "owner_not_warned"]
    assert record.__dict__["reason"] == type(failure).__name__
    site.failing.clear()
    world.pass_days(1 / 1440)
    for _ in range(2):
        assert pass_gate(event(code))
    assert len(site.mails()) == 1


@pytest.mark.parametrize("operation", ["GetItem", "BatchGetItem", "DescribeUserPool"])
def test_whatever_fails_keeps_people_out(site, code, caplog, operation):
    caplog.set_level(logging.DEBUG)
    site.failing[operation] = RuntimeError("arn:aws:secret")
    # Cognito shows this text to the browser.
    assert refusal(event(code)) == "ACCESS_FAILED"
    (record,) = [record for record in caplog.records if record.name.startswith(("service", "fairbuddy"))]
    assert (record.levelname, record.message) == ("ERROR", "gate_failed")
    assert code not in str(record.__dict__)


def test_a_busy_table_does_not_mean_that_the_invitation_is_wrong(site, code, monkeypatch):  # noqa: ARG001
    def fail(_):
        raise ApiError(Refusal.BUSY)

    monkeypatch.setattr(store, "get", fail)
    assert refusal(event(code)) == "ACCESS_FAILED"


@pytest.mark.parametrize(
    "broken",
    [event(source="PreSignUp_ExternalProvider"), {}, {"triggerSource": "PreSignUp_SignUp"}],
)
def test_what_it_does_not_know_stays_outside(site, broken):  # noqa: ARG001
    assert refusal(broken) == "ACCESS_FAILED"


def test_without_a_limit_nobody_should_ask_the_gate(site, code):
    site.limit(None)
    assert refusal(event(code)) == "ACCESS_FAILED"


def test_what_the_browser_hears(site, code):
    pool = Cognito(pre_sign_up=pass_gate)
    account = {"ClientId": "c", "Username": "eve@example.com", "Password": "correct horse battery"}
    with pytest.raises(CognitoError) as caught:
        pool.call("SignUp", account)
    assert caught.value.kind == "UserLambdaValidationException"
    assert str(caught.value) == "PreSignUp failed with error ACCESS_INVITE."
    assert site.calls == []
    invited = {**account, "ClientMetadata": {"invite": code}}
    assert pool.call("SignUp", invited)["UserConfirmed"] is False
