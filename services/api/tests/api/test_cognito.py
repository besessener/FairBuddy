"""The stand-in for Cognito, and what the site sends to the real one."""
# ruff: noqa: S106

import base64
import json
from pathlib import Path

import botocore.session
import pytest
from botocore.validate import ParamValidator

from services.api.local import cognito
from services.api.local.cognito import START_PASSWORD, Cognito, CognitoError, read_token

CONTRACT = Path(__file__).parents[4] / "frontend" / "app" / "lib" / "auth" / "cognito.contract.json"
CALLS = json.loads(CONTRACT.read_text())["operations"]
SERVICE = botocore.session.get_session().get_service_model("cognito-idp")
EMAIL, PASSWORD = "ada@example.com", "correct horse battery"


def passkey(options, purpose, key="key", origin="http://localhost:4173"):
    """What `toJSON()` of the browser returns, without the parts that the stand-in does not read."""
    data = {"type": purpose, "challenge": options["challenge"], "origin": origin, "crossOrigin": False}
    encoded = base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")
    response = {"clientDataJSON": encoded, "transports": ["internal"]}
    return {"id": key, "rawId": key, "type": "public-key", "authenticatorAttachment": "platform", "response": response}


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

    def add_passkey(self, access, key="key"):
        options = self("StartWebAuthnRegistration", **access)["CredentialCreationOptions"]
        self("CompleteWebAuthnRegistration", **access, Credential=passkey(options, "webauthn.create", key))
        return options

    def ask(self, email=EMAIL, **parameters):
        """Return the answer to a sign-in with a passkey, and what goes to the browser."""
        parameters = {"USERNAME": email, "PREFERRED_CHALLENGE": "WEB_AUTHN"} | parameters
        asked = self("InitiateAuth", AuthFlow="USER_AUTH", ClientId="c", AuthParameters=parameters)
        return asked, json.loads(asked["ChallengeParameters"].get("CREDENTIAL_REQUEST_OPTIONS", "null"))

    @staticmethod
    def answer(asked, credential, email=EMAIL):
        given = {"USERNAME": email, "CREDENTIAL": json.dumps(credential)}
        return {
            "ChallengeName": "WEB_AUTHN",
            "ClientId": "c",
            "Session": asked["Session"],
            "ChallengeResponses": given,
        }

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


@pytest.fixture
def access(tokens):
    return {"AccessToken": tokens["AccessToken"]}


@pytest.mark.parametrize("call", CALLS, ids=[call.get("name", call["operation"]) for call in CALLS])
def test_the_real_cognito_understands_what_the_site_sends(call):
    model = SERVICE.operation_model(call["operation"])
    report = ParamValidator().validate(call["request"], model.input_shape)
    assert not report.has_errors(), report.generate_report()
    assert call["response"].keys() <= model.output_shape.members.keys()
    result = call["response"].get("AuthenticationResult", {})
    assert result.keys() <= SERVICE.shape_for("AuthenticationResultType").members.keys()
    for listed in call["response"].get("Credentials", []):
        assert listed.keys() <= SERVICE.shape_for("WebAuthnCredentialDescription").members.keys()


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


def test_a_refresh_is_no_new_sign_in(pool, tokens):
    began = pool.now
    pool.now += 60
    claims = read_token(pool.refresh(tokens["RefreshToken"])["AccessToken"], pool.now)
    assert claims
    assert (claims["auth_time"], claims["iat"]) == (began, pool.now)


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


def test_the_stand_in_knows_every_operation_of_the_site():
    assert {call["operation"] for call in CALLS} <= Cognito._OPERATIONS.keys()  # noqa: SLF001


def test_passkey_answers_look_like_the_real_ones(pool, access):
    """The shapes in the contract come from the real Cognito."""
    real = {call.get("name", call["operation"]): call["response"] for call in CALLS}
    created = pool.add_passkey(access)
    assert created.keys() == real["StartWebAuthnRegistration"]["CredentialCreationOptions"].keys()
    (listed,) = pool("ListWebAuthnCredentials", **access, MaxResults=20)["Credentials"]
    assert listed.keys() == real["ListWebAuthnCredentials"]["Credentials"][0].keys()
    asked, options = pool.ask()
    expected = real["InitiateAuth with a passkey"]
    assert asked.keys() - {"AvailableChallenges"} == expected.keys()
    assert options.keys() == json.loads(expected["ChallengeParameters"]["CREDENTIAL_REQUEST_OPTIONS"]).keys()


def test_sign_in_with_a_passkey(pool, access):
    options = pool.add_passkey(access)
    assert (options["rp"]["id"], options["user"]["name"], options["excludeCredentials"]) == ("localhost", EMAIL, [])
    asked, options = pool.ask("Ada@Example.com")
    assert asked["ChallengeName"] == "WEB_AUTHN"
    assert "WEB_AUTHN" in asked["AvailableChallenges"]
    assert options["allowCredentials"] == [{"type": "public-key", "id": "key", "transports": ["internal"]}]
    answer = pool.answer(asked, passkey(options, "webauthn.get"))
    tokens = pool("RespondToAuthChallenge", **answer)["AuthenticationResult"]
    assert read_token(tokens["AccessToken"], pool.now)
    assert pool.refresh(tokens["RefreshToken"])["AccessToken"]
    assert pool.refused("RespondToAuthChallenge", **answer) == "NotAuthorizedException"


def test_the_passkey_says_whose_it_is(pool, access):
    """The site needs no address: the id in the passkey is a name to sign in with. The real one does the same."""
    handle = pool.add_passkey(access)["user"]["id"]
    sub = base64.urlsafe_b64decode(handle + "=" * (-len(handle) % 4)).decode()
    asked, options = pool.ask(sub)
    answer = pool.answer(asked, passkey(options, "webauthn.get"), sub)
    tokens = pool("RespondToAuthChallenge", **answer)["AuthenticationResult"]
    assert read_token(tokens["AccessToken"], pool.now)


def test_who_has_no_passkey_can_only_choose(pool, access):
    asked, options = pool.ask()
    assert (asked["ChallengeName"], options) == ("SELECT_CHALLENGE", None)
    assert "WEB_AUTHN" not in asked["AvailableChallenges"]
    pool.add_passkey(access)
    asked, options = pool.ask(PREFERRED_CHALLENGE="PASSWORD")
    assert (asked["ChallengeName"], options) == ("SELECT_CHALLENGE", None)
    assert "WEB_AUTHN" in asked["AvailableChallenges"]


def test_an_unknown_address_gets_a_challenge_that_nobody_can_solve(pool):
    asked, options = pool.ask("eve@example.com")
    (made_up,) = options["allowCredentials"]
    answer = pool.answer(asked, passkey(options, "webauthn.get", made_up["id"]), "eve@example.com")
    assert pool.refused("RespondToAuthChallenge", **answer) == "NotAuthorizedException"


@pytest.mark.parametrize(
    "wrong",
    [
        {"purpose": "webauthn.create"},
        {"key": "another"},
        {"origin": "https://example.com"},
        {"options": {"challenge": "old"}},
    ],
    ids=lambda wrong: next(iter(wrong)),
)
def test_a_passkey_that_does_not_fit(pool, access, wrong):
    pool.add_passkey(access)
    asked, options = pool.ask()
    credential = passkey(**{"options": options, "purpose": "webauthn.get"} | wrong)
    assert pool.refused("RespondToAuthChallenge", **pool.answer(asked, credential)) == "NotAuthorizedException"
    # The session is used up, also for the right one.
    right = pool.answer(asked, passkey(options, "webauthn.get"))
    assert pool.refused("RespondToAuthChallenge", **right) == "NotAuthorizedException"


def test_a_passkey_of_somebody_else(pool, access):
    pool.add_passkey(access)
    pool.sign_up("ben@example.com")
    asked, options = pool.ask()
    answer = pool.answer(asked, passkey(options, "webauthn.get"), "ben@example.com")
    assert pool.refused("RespondToAuthChallenge", **answer) == "NotAuthorizedException"


def test_a_sign_in_with_a_passkey_has_three_minutes(pool, access):
    pool.add_passkey(access)
    for seconds, works in ((179, True), (180, False)):
        asked, options = pool.ask()
        answer = pool.answer(asked, passkey(options, "webauthn.get"))
        pool.now += seconds
        if works:
            assert pool("RespondToAuthChallenge", **answer)["AuthenticationResult"]
        else:
            assert pool.refused("RespondToAuthChallenge", **answer) == "NotAuthorizedException"


def test_what_is_not_a_passkey(pool, access):
    pool.add_passkey(access)
    answer = pool.answer(pool.ask()[0], {})
    assert pool.refused("RespondToAuthChallenge", **answer) == "InvalidParameterException"
    answer = pool.answer(pool.ask()[0], {"id": "key", "response": {"clientDataJSON": "?"}})
    assert pool.refused("RespondToAuthChallenge", **answer) == "InvalidParameterException"
    answer = pool.answer(pool.ask()[0], {})
    answer["ChallengeResponses"]["CREDENTIAL"] = "?"
    assert pool.refused("RespondToAuthChallenge", **answer) == "InvalidParameterException"
    assert pool.refused("RespondToAuthChallenge", ChallengeName="SMS_MFA") == "InvalidParameterException"
    text = {**access, "Credential": "text"}
    assert pool.refused("CompleteWebAuthnRegistration", **text) == "InvalidParameterException"


def test_add_and_remove_passkeys(pool, access):
    def ids():
        return [listed["CredentialId"] for listed in pool("ListWebAuthnCredentials", **access)["Credentials"]]

    assert ids() == []
    pool.add_passkey(access)
    assert pool.add_passkey(access, "second")["excludeCredentials"] == [{"type": "public-key", "id": "key"}]
    assert ids() == ["key", "second"]
    pool("DeleteWebAuthnCredential", **access, CredentialId="key")
    assert pool.refused("DeleteWebAuthnCredential", **access, CredentialId="key") == "ResourceNotFoundException"
    assert ids() == ["second"]
    # Neither a new password nor a new address changes them.
    change = {"PreviousPassword": PASSWORD, "ProposedPassword": "another long password"}
    pool("ChangePassword", **access, **change)
    pool("UpdateUserAttributes", **access, UserAttributes=[{"Name": "email", "Value": "ada.new@example.com"}])
    pool("VerifyUserAttribute", **access, AttributeName="email", Code="123456")
    assert pool.ask("ada.new@example.com")[1]["allowCredentials"][0]["id"] == "second"


def test_a_registration_that_does_not_fit(pool, access):
    def refused(options, purpose="webauthn.create", **wrong):
        return pool.refused("CompleteWebAuthnRegistration", **access, Credential=passkey(options, purpose, **wrong))

    assert refused({"challenge": ""}) == "WebAuthnChallengeNotFoundException"
    old = pool("StartWebAuthnRegistration", **access)["CredentialCreationOptions"]
    options = pool.add_passkey(access)
    assert refused(options) == "WebAuthnChallengeNotFoundException"
    options = pool("StartWebAuthnRegistration", **access)["CredentialCreationOptions"]
    assert refused(old) == "WebAuthnChallengeNotFoundException"
    assert refused(options, origin="https://localhost.example.com") == "WebAuthnOriginNotAllowedException"
    assert refused(options, "webauthn.get") == "InvalidParameterException"


def test_twenty_passkeys_are_enough(pool, access):
    for number in range(20):
        pool.add_passkey(access, f"key {number}")
    assert pool.refused("StartWebAuthnRegistration", **access) == "LimitExceededException"
    pool("DeleteWebAuthnCredential", **access, CredentialId="key 0")
    pool.add_passkey(access)


def welcome(pool, email=EMAIL, **more):
    return pool("AdminCreateUser", UserPoolId="p", Username=email, **more)["User"]


def choose(asked, chosen="another long password", email=EMAIL):
    return {
        "ChallengeName": "NEW_PASSWORD_REQUIRED",
        "ClientId": "c",
        "Session": asked["Session"],
        "ChallengeResponses": {"USERNAME": email, "NEW_PASSWORD": chosen},
    }


def test_from_the_start_password_to_one_of_their_own(pool):
    user = welcome(pool, "Ada@Example.com")
    assert user["UserStatus"] == "FORCE_CHANGE_PASSWORD"
    asked = pool("InitiateAuth", **pool.credentials(password=START_PASSWORD))
    real = next(call["response"] for call in CALLS if call.get("name") == "InitiateAuth with a start password")
    assert asked.keys() == real.keys()
    assert asked["ChallengeParameters"].keys() == real["ChallengeParameters"].keys()
    assert json.loads(asked["ChallengeParameters"]["userAttributes"])["email"] == EMAIL
    assert pool.refused("RespondToAuthChallenge", **choose(asked, "x" * 11)) == "InvalidPasswordException"
    tokens = pool("RespondToAuthChallenge", **choose(asked))["AuthenticationResult"]
    claims = read_token(tokens["AccessToken"], pool.now)
    assert claims
    assert claims["sub"] == user["Username"]
    assert pool.refused("RespondToAuthChallenge", **choose(asked)) == "NotAuthorizedException"
    old = pool.credentials(password=START_PASSWORD)
    assert pool.refused("InitiateAuth", **old) == "NotAuthorizedException"
    assert pool.sign_in(password="another long password")
    pool("ForgotPassword", ClientId="c", Username=EMAIL)


def test_a_first_password_that_does_not_fit(pool):
    welcome(pool)
    welcome(pool, "ben@example.com")
    start = pool.credentials(password=START_PASSWORD)
    asked = pool("InitiateAuth", **start)
    assert pool.refused("RespondToAuthChallenge", **choose(asked, email="ben@example.com")) == "NotAuthorizedException"
    asked = pool("InitiateAuth", **start)
    pool.now += 180
    assert pool.refused("RespondToAuthChallenge", **choose(asked)) == "NotAuthorizedException"
    # What waits for a passkey is no way to a new password.
    pool.sign_up("mia@example.com")
    pool.confirm("mia@example.com")
    access = {"AccessToken": pool.sign_in("mia@example.com")["AccessToken"]}
    pool.add_passkey(access)
    waiting, _ = pool.ask("mia@example.com")
    chosen = choose(waiting, email="mia@example.com")
    assert pool.refused("RespondToAuthChallenge", **chosen) == "NotAuthorizedException"
    assert pool("InitiateAuth", **start)["ChallengeName"] == "NEW_PASSWORD_REQUIRED"


def test_nobody_resets_a_start_password(pool):
    welcome(pool)
    assert pool.refused("ForgotPassword", ClientId="c", Username=EMAIL) == "NotAuthorizedException"


def test_accounts_that_the_owner_creates(pool):
    who = {"UserPoolId": "p", "Username": EMAIL}
    assert pool.refused("AdminCreateUser", **who, MessageAction="RESEND") == "UserNotFoundException"
    first = welcome(pool)
    assert pool.refused("AdminCreateUser", **who) == "UsernameExistsException"
    assert welcome(pool, MessageAction="RESEND") == first
    pool.sign_up("ben@example.com")
    ben = {**who, "Username": "ben@example.com", "MessageAction": "RESEND"}
    assert pool.refused("AdminCreateUser", **ben) == "UnsupportedUserStateException"
    assert pool("DescribeUserPool", UserPoolId="p")["UserPool"] == {"Id": "p", "EstimatedNumberOfUsers": 2}


def test_what_the_trigger_gets():
    events = []
    cognito = Cognito(pre_sign_up=events.append)
    account = {
        "ClientId": "c",
        "Username": EMAIL,
        "Password": PASSWORD,
        "UserAttributes": [{"Name": "email", "Value": EMAIL}],
    }
    cognito.call("SignUp", {**account, "ClientMetadata": {"invite": "x"}})
    for wrong in ({"Password": "x"}, {"Username": "ada"}):
        with pytest.raises(CognitoError):
            cognito.call("SignUp", {**account, **wrong})
    # Taken or not: the trigger comes first.
    with pytest.raises(CognitoError, match="already exists"):
        cognito.call("SignUp", account)
    assert [event["triggerSource"] for event in events] == ["PreSignUp_SignUp"] * 2
    assert [event["request"].get("clientMetadata") for event in events] == [{"invite": "x"}, None]
    assert events[0]["request"]["userAttributes"] == {"email": EMAIL}
