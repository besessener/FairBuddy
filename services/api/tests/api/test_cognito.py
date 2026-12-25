"""The stand-in for Cognito, and what the site sends to the real one."""
# ruff: noqa: S106

import json
from pathlib import Path

import botocore.session
import pytest
from botocore.validate import ParamValidator

from services.api.local import cognito
from services.api.local.cognito import Cognito, CognitoError, read_token

CONTRACT = Path(__file__).parents[4] / "frontend" / "app" / "lib" / "auth" / "cognito.contract.json"
CALLS = json.loads(CONTRACT.read_text())["operations"]
SERVICE = botocore.session.get_session().get_service_model("cognito-idp")
EMAIL, PASSWORD = "ada@example.com", "correct horse battery"


class Pool:
    """A pool with a clock that can be moved."""

    def __init__(self):
        self.now = 1000.0
        self.cognito = Cognito(lambda: self.now)

    def __call__(self, operation, **request):
        answer = self.cognito.call(operation, request)
        shape = SERVICE.operation_model(operation).output_shape
        assert answer.keys() <= (shape.members.keys() if shape else set())
        return answer

    def refused(self, operation, **request):
        with pytest.raises(CognitoError) as caught:
            self.cognito.call(operation, request)
        return caught.value.kind

    def sign_up(self, email=EMAIL, password=PASSWORD):
        attributes = [{"Name": "email", "Value": email}]
        return self("SignUp", ClientId="c", Username=email, Password=password, UserAttributes=attributes)

    def confirm(self, email=EMAIL):
        self("ConfirmSignUp", ClientId="c", Username=email, ConfirmationCode="123456")

    @staticmethod
    def credentials(email=EMAIL, password=PASSWORD):
        given = {"USERNAME": email, "PASSWORD": password}
        return {"AuthFlow": "USER_PASSWORD_AUTH", "ClientId": "c", "AuthParameters": given}

    def sign_in(self, email=EMAIL, password=PASSWORD):
        return self("InitiateAuth", **self.credentials(email, password))["AuthenticationResult"]

    def refresh(self, token):
        return self("GetTokensFromRefreshToken", ClientId="c", RefreshToken=token)["AuthenticationResult"]


@pytest.fixture
def pool():
    return Pool()


@pytest.fixture
def tokens(pool):
    pool.sign_up()
    pool.confirm()
    return pool.sign_in()


@pytest.mark.parametrize("call", CALLS, ids=[call["operation"] for call in CALLS])
def test_the_real_cognito_understands_what_the_site_sends(call):
    model = SERVICE.operation_model(call["operation"])
    report = ParamValidator().validate(call["request"], model.input_shape)
    assert not report.has_errors(), report.generate_report()
    assert call["response"].keys() <= model.output_shape.members.keys()
    result = call["response"].get("AuthenticationResult", {})
    assert result.keys() <= SERVICE.shape_for("AuthenticationResultType").members.keys()


def test_the_errors_exist(pool):
    known = {error.name for name in SERVICE.operation_names for error in SERVICE.operation_model(name).error_shapes}
    source = Path(cognito.__file__).read_text()
    raised = {part.partition('"')[0] + "Exception" for part in source.split('CognitoError("')[1:]}
    assert raised - {"UnknownOperationException"} <= known
    assert pool.refused("Nope") == "UnknownOperationException"
    assert pool.refused("SignUp") == "InvalidParameterException"


def test_from_sign_up_to_the_first_token(pool):
    signed_up = pool.sign_up("Ada@Example.com")
    assert signed_up["UserConfirmed"] is False
    assert "ada" not in str(signed_up["CodeDeliveryDetails"])
    assert pool.refused("InitiateAuth", **pool.credentials()) == "UserNotConfirmedException"
    assert pool.refused("InitiateAuth", **pool.credentials(password="x")) == "NotAuthorizedException"
    wrong = {"ClientId": "c", "Username": EMAIL, "ConfirmationCode": "000000"}
    assert pool.refused("ConfirmSignUp", **wrong) == "CodeMismatchException"
    pool.confirm()
    assert pool.refused("ConfirmSignUp", **wrong) == "NotAuthorizedException"
    tokens = pool.sign_in()
    claims = read_token(tokens["AccessToken"], pool.now)
    assert claims
    assert (claims["sub"], claims["exp"] - pool.now) == (signed_up["UserSub"], tokens["ExpiresIn"])
    attributes = pool("GetUser", AccessToken=tokens["AccessToken"])["UserAttributes"]
    assert {"Name": "email", "Value": EMAIL} in attributes


def test_who_cannot_sign_up(pool):
    pool.sign_up()
    taken = {"ClientId": "c", "Username": EMAIL.upper(), "Password": PASSWORD}
    assert pool.refused("SignUp", **taken) == "UsernameExistsException"
    assert pool.refused("SignUp", **{**taken, "Password": "x" * 11}) == "InvalidPasswordException"
    assert pool.refused("SignUp", **{**taken, "Username": "ada"}) == "InvalidParameterException"
    assert pool.refused("InitiateAuth", AuthFlow="USER_SRP_AUTH") == "InvalidParameterException"


def test_an_address_that_was_never_confirmed(pool):
    """Without a confirmed address there is no way to reset a password."""
    pool.sign_up()
    assert pool.refused("ForgotPassword", ClientId="c", Username=EMAIL) == "InvalidParameterException"
    reset = {"ClientId": "c", "Username": EMAIL, "ConfirmationCode": "123456", "Password": "another long password"}
    assert pool.refused("ConfirmForgotPassword", **reset) == "ExpiredCodeException"
    pool("ResendConfirmationCode", ClientId="c", Username=EMAIL)
    pool.confirm()
    pool("ResendConfirmationCode", ClientId="c", Username=EMAIL)
    assert pool.refused("ConfirmForgotPassword", **reset) == "ExpiredCodeException"
    pool("ForgotPassword", ClientId="c", Username=EMAIL)
    assert pool.refused("ConfirmForgotPassword", **{**reset, "Password": "x"}) == "InvalidPasswordException"
    pool("ConfirmForgotPassword", **reset)
    assert pool.refused("ConfirmForgotPassword", **reset) == "ExpiredCodeException"
    assert pool.sign_in(password="another long password")


def test_nobody_learns_which_addresses_exist(pool):
    who = {"ClientId": "c", "Username": "eve@example.com"}
    for operation in ("ForgotPassword", "ResendConfirmationCode"):
        assert pool(operation, **who)["CodeDeliveryDetails"]["Destination"] == "e***@e***"
    assert pool.refused("ConfirmSignUp", **who, ConfirmationCode="123456") == "ExpiredCodeException"
    assert pool.refused("InitiateAuth", **pool.credentials("eve@example.com")) == "NotAuthorizedException"


def test_refresh_tokens_replace_each_other(pool, tokens):
    first = tokens["RefreshToken"]
    second = pool.refresh(first)
    assert second["RefreshToken"] != first
    pool.now += 30
    assert pool.refresh(first)["AccessToken"]
    pool.now += 1
    lost = {"ClientId": "c", "RefreshToken": first}
    assert pool.refused("GetTokensFromRefreshToken", **lost) == "RefreshTokenReuseException"
    assert pool.refresh(second["RefreshToken"])
    pool.now += 90 * 86_400
    assert pool.refused("GetTokensFromRefreshToken", **lost) == "NotAuthorizedException"
    assert pool.refused("GetTokensFromRefreshToken", ClientId="c", RefreshToken="x") == "NotAuthorizedException"


def test_signing_out_ends_one_session_or_all(pool, tokens):
    second, third = pool.sign_in(), pool.sign_in()
    pool("RevokeToken", ClientId="c", Token=tokens["RefreshToken"])
    pool("RevokeToken", ClientId="c", Token="unknown")
    ended = {"ClientId": "c", "RefreshToken": tokens["RefreshToken"]}
    assert pool.refused("GetTokensFromRefreshToken", **ended) == "NotAuthorizedException"
    assert pool.refused("GetUser", AccessToken=tokens["AccessToken"]) == "NotAuthorizedException"
    # API Gateway does not know: the token works there until it expires.
    assert read_token(tokens["AccessToken"], pool.now)
    pool("GlobalSignOut", AccessToken=second["AccessToken"])
    assert pool.refused("GetUser", AccessToken=third["AccessToken"]) == "NotAuthorizedException"


def test_access_tokens_expire(pool, tokens):
    pool.now += 1799
    assert read_token(tokens["AccessToken"], pool.now)
    pool.now += 1
    assert read_token(tokens["AccessToken"], pool.now) is None
    assert pool.refused("GetUser", AccessToken=tokens["AccessToken"]) == "NotAuthorizedException"


def test_what_is_not_an_access_token(pool, tokens):
    for token in ("", "a.b.c", "a", "a.bnVsbA.c", "a.e30.c", tokens["IdToken"]):
        assert read_token(token, pool.now) is None


def test_change_the_password(pool, tokens):
    access = {"AccessToken": tokens["AccessToken"], "ProposedPassword": "another long password"}
    assert pool.refused("ChangePassword", **access, PreviousPassword="x") == "NotAuthorizedException"
    short = {**access, "PreviousPassword": PASSWORD, "ProposedPassword": "x"}
    assert pool.refused("ChangePassword", **short) == "InvalidPasswordException"
    pool("ChangePassword", **access, PreviousPassword=PASSWORD)
    assert pool.sign_in(password="another long password")


def test_change_the_address(pool, tokens):
    pool.sign_up("ben@example.com")
    access = {"AccessToken": tokens["AccessToken"]}

    def change(email):
        return {**access, "UserAttributes": [{"Name": "email", "Value": email}]}

    code = {**access, "AttributeName": "email", "Code": "123456"}
    assert pool.refused("UpdateUserAttributes", **change("ben@example.com")) == "AliasExistsException"
    assert pool("UpdateUserAttributes", **change(EMAIL)) == {"CodeDeliveryDetailsList": []}
    assert pool.refused("VerifyUserAttribute", **code) == "ExpiredCodeException"
    pool("UpdateUserAttributes", **change("typo@example.com"))
    pool("UpdateUserAttributes", **change("ada.new@example.com"))
    assert pool.sign_in()
    assert pool.refused("VerifyUserAttribute", **{**code, "Code": "0"}) == "CodeMismatchException"
    pool("VerifyUserAttribute", **code)
    assert pool.refused("InitiateAuth", **pool.credentials()) == "NotAuthorizedException"
    assert pool.sign_in("ada.new@example.com")
    assert {"Name": "email", "Value": "ada.new@example.com"} in pool("GetUser", **access)["UserAttributes"]


def test_delete_the_user(pool, tokens):
    access = {"AccessToken": tokens["AccessToken"]}
    assert pool("DeleteUser", **access) == {}
    assert pool.refused("DeleteUser", **access) == "UserNotFoundException"
    left = {"ClientId": "c", "RefreshToken": tokens["RefreshToken"]}
    assert pool.refused("GetTokensFromRefreshToken", **left) == "NotAuthorizedException"
    pool.sign_up()
