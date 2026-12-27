"""A stand-in for Cognito: the operations that the site uses, with the settings of infrastructure/cognito.py.

Users live in memory. The code in every email is 123456, and the password in every welcome START_PASSWORD. Tokens are
not signed. For the same reason the signature of a passkey is not checked, only what the browser says it signed:
challenge, purpose and origin.
"""
# ruff: noqa: EM101

import base64
import json
import secrets
import time
import uuid
from dataclasses import dataclass, field
from threading import Lock
from typing import TYPE_CHECKING, Any
from urllib.parse import urlsplit

from . import POOL, REGION

if TYPE_CHECKING:
    from collections.abc import Callable

CODE = "123456"
START_PASSWORD = "start-with-this-123"  # noqa: S105
SCOPE = "aws.cognito.signin.user.admin"
_ACCESS_SECONDS = 30 * 60
_REFRESH_SECONDS = 90 * 86_400
_GRACE_SECONDS = 30
_PASSWORD_LENGTH = 12
_PASSKEY_DOMAIN = "localhost"
_PASSKEY_LIMIT = 20
_CHALLENGE_SECONDS = 3 * 60

type _Json = dict[str, Any]


class CognitoError(Exception):
    """An error with the name that Cognito gives it."""

    def __init__(self, kind: str, message: str) -> None:
        """Keep the name for `__type`."""
        super().__init__(message)
        self.kind = f"{kind}Exception"


@dataclass
class _User:
    email: str
    password: str
    sub: str = field(default_factory=lambda: str(uuid.uuid4()))
    confirmed: bool = False
    # Somebody else made the account, and nobody has chosen a password yet.
    has_start_password: bool = False
    # For what a code was sent and not used yet: "signup", "reset", or the new address.
    codes: set[str] = field(default_factory=set)
    # What ListWebAuthnCredentials says about each passkey, by its id.
    passkeys: dict[str, _Json] = field(default_factory=dict)
    # Of the passkey that is being added.
    challenge: str = ""


@dataclass
class _Session:
    """One sign-in: its refresh tokens replace each other, and all end together."""

    user: _User
    ends: float
    ended: bool = False


def _encode(content: bytes) -> str:
    return base64.urlsafe_b64encode(content).decode().rstrip("=")


def _pack(part: _Json) -> str:
    return _encode(json.dumps(part).encode())


def _unpack(text: str) -> _Json:
    return json.loads(base64.urlsafe_b64decode(text + "=" * (-len(text) % 4)))


def read_token(token: str, now: float) -> _Json | None:
    """Return the claims of an access token that has not expired. This is all that API Gateway looks at."""
    try:
        claims = _unpack(token.split(".")[1])
        return claims if claims["exp"] > now and claims["scope"] == SCOPE else None
    except IndexError, KeyError, TypeError, ValueError:
        return None


class Cognito:
    """All users and sessions."""

    def __init__(
        self,
        clock: Callable[[], float] = time.time,
        pre_sign_up: Callable[[_Json], object] = lambda _: None,
    ) -> None:
        """Start without users. `pre_sign_up` gets what Cognito sends to that trigger, and raises to refuse."""
        self._now = clock
        self._pre_sign_up = pre_sign_up
        self._lock = Lock()
        self._users: dict[str, _User] = {}
        self._access: dict[str, _Session] = {}
        # A refresh token, and when it was replaced by a newer one.
        self._refresh: dict[str, tuple[_Session, float | None]] = {}
        # Sign-ins that wait for a passkey or a new password: who, the challenge, and until when.
        self._waiting: dict[str, tuple[_User | None, str, float]] = {}

    def call(self, operation: str, request: _Json) -> _Json:
        """Answer one operation. Raises CognitoError."""
        answer = self._OPERATIONS.get(operation)
        if answer is None:
            raise CognitoError("UnknownOperation", operation)
        try:
            if operation == "SignUp":
                # Outside the lock, because the gate asks how many users there are.
                self._ask_the_gate(request)
            with self._lock:
                return answer(self, request)
        except KeyError as error:
            raise CognitoError("InvalidParameter", f"Missing required parameter {error}") from error

    # ------------------------------------------------------------ helpers

    def _ask_the_gate(self, request: _Json) -> None:
        """Call the trigger as Cognito does: with a password that is long enough, also for an address that is taken."""
        self._email_of(request)
        self._check_password(request["Password"])
        event = {
            "version": "1",
            "triggerSource": "PreSignUp_SignUp",
            "region": REGION,
            "userPoolId": POOL,
            "userName": str(uuid.uuid4()),
            "callerContext": {"awsSdkVersion": "aws-sdk-unknown-unknown", "clientId": request["ClientId"]},
            "request": {
                "userAttributes": {item["Name"]: item["Value"] for item in request.get("UserAttributes", [])},
                "validationData": None,
                **({"clientMetadata": request["ClientMetadata"]} if "ClientMetadata" in request else {}),
            },
            "response": {"autoConfirmUser": False, "autoVerifyEmail": False, "autoVerifyPhone": False},
        }
        try:
            self._pre_sign_up(event)
        except Exception as error:
            raise CognitoError("UserLambdaValidation", f"PreSignUp failed with error {error}.") from error

    @staticmethod
    def _email_of(request: _Json) -> str:
        email = request["Username"].lower()
        name, _, domain = email.partition("@")
        if not name or not domain:
            raise CognitoError("InvalidParameter", "Username should be an email.")
        return email

    def _find(self, request: _Json) -> _User | None:
        return self._users.get(request["Username"].lower())

    def _named(self, name: str) -> _User | None:
        """Find who signs in: by the address, or by the id, which is what a passkey knows."""
        by_id = (user for user in self._users.values() if user.sub == name)
        return self._users.get(name.lower()) or next(by_id, None)

    def _signed_in(self, request: _Json) -> _Session:
        token = request["AccessToken"]
        if read_token(token, self._now()) is None:
            raise CognitoError("NotAuthorized", "Invalid Access Token")
        session = self._access.get(_unpack(token.split(".")[1])["jti"])
        if session is None or session.ended:
            raise CognitoError("NotAuthorized", "Access Token has been revoked")
        if session.user.email not in self._users:
            raise CognitoError("UserNotFound", "User does not exist.")
        return session

    @staticmethod
    def _use_code(user: _User | None, purpose: str, code: str) -> _User:
        """Take a code. An address without an account gets the same answer as a code that was never sent."""
        if user is None or purpose not in user.codes:
            raise CognitoError("ExpiredCode", "Invalid code provided, please request a code again.")
        if code != CODE:
            raise CognitoError("CodeMismatch", "Invalid verification code provided, please try again.")
        user.codes.discard(purpose)
        return user

    @staticmethod
    def _check_password(password: str) -> str:
        if len(password) < _PASSWORD_LENGTH:
            raise CognitoError("InvalidPassword", "Password did not conform with policy: Password not long enough")
        return password

    @staticmethod
    def _sent(email: str) -> _Json:
        name, _, domain = email.partition("@")
        hidden = f"{name[0]}***@{domain[0]}***"
        details = {"AttributeName": "email", "DeliveryMedium": "EMAIL", "Destination": hidden}
        return {"CodeDeliveryDetails": details}

    def _tokens(self, session: _Session) -> _Json:
        now, token_id = int(self._now()), str(uuid.uuid4())
        claims = {
            "sub": session.user.sub,
            "auth_time": int(session.ends - _REFRESH_SECONDS),
            "exp": now + _ACCESS_SECONDS,
            "iat": now,
            "jti": token_id,
        }
        refresh_token = secrets.token_urlsafe(32)
        self._access[token_id] = session
        self._refresh[refresh_token] = (session, None)
        header = _pack({"alg": "none"})
        return {
            "AuthenticationResult": {
                "AccessToken": f"{header}.{_pack({**claims, 'token_use': 'access', 'scope': SCOPE})}.",
                "IdToken": f"{header}.{_pack({**claims, 'token_use': 'id', 'email': session.user.email})}.",
                "RefreshToken": refresh_token,
                "ExpiresIn": _ACCESS_SECONDS,
                "TokenType": "Bearer",
            },
        }

    def _new_session(self, user: _User) -> _Json:
        return {**self._tokens(_Session(user, self._now() + _REFRESH_SECONDS)), "ChallengeParameters": {}}

    def _ask_for_passkey(self, user: _User | None, preferred: str) -> _Json:
        """Start a sign-in with a passkey. An address without an account gets a passkey that nobody has."""
        session, challenge = secrets.token_urlsafe(32), secrets.token_urlsafe(16)
        available = ["PASSWORD_SRP", "PASSWORD"]
        passkeys = {_encode(secrets.token_bytes(32)): ["internal"]}
        if user:
            passkeys = {key: passkey["AuthenticatorTransports"] for key, passkey in user.passkeys.items()}
        if passkeys:
            available.append("WEB_AUTHN")
        answer = {"AvailableChallenges": available, "Session": session}
        if not passkeys or preferred != "WEB_AUTHN":
            return {**answer, "ChallengeName": "SELECT_CHALLENGE", "ChallengeParameters": {}}
        self._waiting[session] = (user, challenge, self._now() + _CHALLENGE_SECONDS)
        options = {
            "challenge": challenge,
            "timeout": _CHALLENGE_SECONDS * 1000,
            "rpId": _PASSKEY_DOMAIN,
            "allowCredentials": [
                {"type": "public-key", "id": key, "transports": transports} for key, transports in passkeys.items()
            ],
            "userVerification": "required",
        }
        parameters = {"CREDENTIAL_REQUEST_OPTIONS": json.dumps(options)}
        return {**answer, "ChallengeName": "WEB_AUTHN", "ChallengeParameters": parameters}

    @staticmethod
    def _signed_data(credential: _Json) -> tuple[str, str, bool]:
        """Return what the browser signed: purpose, challenge, and whether it did so on our site."""
        try:
            data = _unpack(credential["response"]["clientDataJSON"])
            return data["type"], data["challenge"], urlsplit(data["origin"]).hostname == _PASSKEY_DOMAIN
        except (TypeError, ValueError) as error:
            raise CognitoError("InvalidParameter", "Invalid credential") from error

    # ------------------------------------------------------------ operations

    def _sign_up(self, request: _Json) -> _Json:
        email = self._email_of(request)
        if email in self._users:
            raise CognitoError("UsernameExists", "User already exists")
        user = _User(email, request["Password"], codes={"signup"})
        self._users[email] = user
        return {"UserConfirmed": False, "UserSub": user.sub, **self._sent(email)}

    def _confirm_sign_up(self, request: _Json) -> _Json:
        user = self._find(request)
        if user and user.confirmed:
            raise CognitoError("NotAuthorized", "User cannot be confirmed. Current status is CONFIRMED")
        self._use_code(user, "signup", request["ConfirmationCode"]).confirmed = True
        return {}

    def _resend_confirmation_code(self, request: _Json) -> _Json:
        user = self._find(request)
        if user and not user.confirmed:
            user.codes.add("signup")
        # The real one says "sent" to everybody, even to somebody who is confirmed already.
        return self._sent(request["Username"])

    def _initiate_auth(self, request: _Json) -> _Json:
        if request["AuthFlow"] not in {"USER_AUTH", "USER_PASSWORD_AUTH"}:
            raise CognitoError("InvalidParameter", f"{request['AuthFlow']} is not enabled for the client.")
        given = request["AuthParameters"]
        user = self._named(given["USERNAME"])
        if request["AuthFlow"] == "USER_AUTH":
            return self._ask_for_passkey(user, given.get("PREFERRED_CHALLENGE", ""))
        if user is None or user.password != given["PASSWORD"]:
            raise CognitoError("NotAuthorized", "Incorrect username or password.")
        if not user.confirmed:
            raise CognitoError("UserNotConfirmed", "User is not confirmed.")
        if user.has_start_password:
            return self._ask_for_password(user)
        return self._new_session(user)

    def _ask_for_password(self, user: _User) -> _Json:
        session = secrets.token_urlsafe(32)
        self._waiting[session] = (user, "", self._now() + _CHALLENGE_SECONDS)
        parameters = {
            "USER_ID_FOR_SRP": user.sub,
            "requiredAttributes": "[]",
            "userAttributes": json.dumps({"email_verified": "true", "email": user.email}),
        }
        return {"ChallengeName": "NEW_PASSWORD_REQUIRED", "Session": session, "ChallengeParameters": parameters}

    def _take_password(self, request: _Json) -> _Json:
        """Take the first password of somebody's own. One that is too short does not use up the session."""
        given, now = request["ChallengeResponses"], self._now()
        password = self._check_password(given["NEW_PASSWORD"])
        user, _, ends = self._waiting.pop(request["Session"], (None, "", now))
        if user is None or not user.has_start_password or ends <= now:
            raise CognitoError("NotAuthorized", "Invalid session for the user, session is expired.")
        if self._named(given["USERNAME"]) is not user:
            raise CognitoError("NotAuthorized", "Invalid session for the user.")
        user.password, user.has_start_password = password, False
        return self._new_session(user)

    def _respond_to_auth_challenge(self, request: _Json) -> _Json:
        if request["ChallengeName"] == "NEW_PASSWORD_REQUIRED":
            return self._take_password(request)
        if request["ChallengeName"] != "WEB_AUTHN":
            raise CognitoError("InvalidParameter", f"{request['ChallengeName']} is not a challenge of this pool.")
        given, now = request["ChallengeResponses"], self._now()
        user, challenge, ends = self._waiting.pop(request["Session"], (None, "", now))
        if ends <= now:
            raise CognitoError("NotAuthorized", "Invalid session for the user, session can only be used once.")
        try:
            credential = json.loads(given["CREDENTIAL"])
        except ValueError as error:
            raise CognitoError("InvalidParameter", "Invalid credential") from error
        signed = self._signed_data(credential) == ("webauthn.get", challenge, True)
        if (
            user is None
            or self._named(given["USERNAME"]) is not user
            or credential["id"] not in user.passkeys
            or not signed
        ):
            raise CognitoError("NotAuthorized", "Incorrect username or password.")
        return self._new_session(user)

    def _get_tokens_from_refresh_token(self, request: _Json) -> _Json:
        token, now = request["RefreshToken"], self._now()
        session, replaced_at = self._refresh.get(token, (None, None))
        if session is None or session.ends <= now:
            raise CognitoError("NotAuthorized", "Invalid Refresh Token")
        if session.ended or session.user.email not in self._users:
            raise CognitoError("NotAuthorized", "Refresh Token has been revoked")
        if replaced_at is None:
            self._refresh[token] = (session, now)
        elif now - replaced_at > _GRACE_SECONDS:
            raise CognitoError("RefreshTokenReuse", "Refresh token has been reused")
        return self._tokens(session)

    def _forgot_password(self, request: _Json) -> _Json:
        user = self._find(request)
        if user and not user.confirmed:
            message = "Cannot reset password for the user as there is no registered/verified email or phone_number"
            raise CognitoError("InvalidParameter", message)
        if user and user.has_start_password:
            raise CognitoError("NotAuthorized", "User password cannot be reset in the current state.")
        if user:
            user.codes.add("reset")
        return self._sent(request["Username"])

    def _confirm_forgot_password(self, request: _Json) -> _Json:
        password = self._check_password(request["Password"])
        self._use_code(self._find(request), "reset", request["ConfirmationCode"]).password = password
        return {}

    def _change_password(self, request: _Json) -> _Json:
        user = self._signed_in(request).user
        if user.password != request["PreviousPassword"]:
            raise CognitoError("NotAuthorized", "Incorrect username or password.")
        user.password = self._check_password(request["ProposedPassword"])
        return {}

    def _get_user(self, request: _Json) -> _Json:
        user = self._signed_in(request).user
        attributes = {"sub": user.sub, "email": user.email, "email_verified": "true"}
        return {
            "Username": user.sub,
            "UserAttributes": [{"Name": name, "Value": value} for name, value in attributes.items()],
        }

    def _update_user_attributes(self, request: _Json) -> _Json:
        user = self._signed_in(request).user
        (email,) = [attribute["Value"].lower() for attribute in request["UserAttributes"]]
        if email == user.email:
            return {"CodeDeliveryDetailsList": []}
        self._require_free(email)
        # The old address stays until the new one is verified. Only the newest code counts.
        user.codes = {purpose for purpose in user.codes if "@" not in purpose} | {email}
        return {"CodeDeliveryDetailsList": [self._sent(email)["CodeDeliveryDetails"]]}

    def _require_free(self, email: str) -> None:
        if email in self._users:
            raise CognitoError("AliasExists", "An account with the given email already exists.")

    def _verify_user_attribute(self, request: _Json) -> _Json:
        user = self._signed_in(request).user
        email = next((purpose for purpose in user.codes if "@" in purpose), "")
        self._use_code(user, email, request["Code"])
        self._require_free(email)
        del self._users[user.email]
        user.email = email
        self._users[email] = user
        return {}

    def _start_web_authn_registration(self, request: _Json) -> _Json:
        user = self._signed_in(request).user
        if len(user.passkeys) >= _PASSKEY_LIMIT:
            raise CognitoError("LimitExceeded", "Too many passkeys.")
        user.challenge = secrets.token_urlsafe(16)
        options = {
            "rp": {"id": _PASSKEY_DOMAIN, "name": _PASSKEY_DOMAIN},
            "user": {"id": _encode(user.sub.encode()), "name": user.email, "displayName": user.email},
            "challenge": user.challenge,
            "pubKeyCredParams": [{"type": "public-key", "alg": -7}, {"type": "public-key", "alg": -257}],
            "timeout": 60_000,
            "excludeCredentials": [{"type": "public-key", "id": key} for key in user.passkeys],
            "authenticatorSelection": {
                "requireResidentKey": True,
                "residentKey": "required",
                "userVerification": "required",
            },
        }
        return {"CredentialCreationOptions": options}

    def _complete_web_authn_registration(self, request: _Json) -> _Json:
        user, credential = self._signed_in(request).user, request["Credential"]
        purpose, challenge, ours = self._signed_data(credential)
        if purpose != "webauthn.create":
            raise CognitoError("InvalidParameter", "Invalid credential")
        if not ours:
            raise CognitoError("WebAuthnOriginNotAllowed", "The origin does not belong to the relying party.")
        if not user.challenge or challenge != user.challenge:
            raise CognitoError("WebAuthnChallengeNotFound", "The challenge does not exist.")
        user.passkeys[credential["id"]] = {
            "CredentialId": credential["id"],
            "FriendlyCredentialName": "Device-bound Passkey",
            "RelyingPartyId": _PASSKEY_DOMAIN,
            "AuthenticatorAttachment": credential.get("authenticatorAttachment") or "platform",
            "AuthenticatorTransports": credential["response"].get("transports", []),
            "CreatedAt": self._now(),
        }
        user.challenge = ""
        return {}

    def _list_web_authn_credentials(self, request: _Json) -> _Json:
        return {"Credentials": list(self._signed_in(request).user.passkeys.values())}

    def _delete_web_authn_credential(self, request: _Json) -> _Json:
        if self._signed_in(request).user.passkeys.pop(request["CredentialId"], None) is None:
            raise CognitoError("ResourceNotFound", "The credential does not exist")
        return {}

    def _revoke_token(self, request: _Json) -> _Json:
        session, _ = self._refresh.get(request["Token"], (None, None))
        if session:
            session.ended = True
        return {}

    def _global_sign_out(self, request: _Json) -> _Json:
        user = self._signed_in(request).user
        for session in self._access.values():
            if session.user is user:
                session.ended = True
        return {}

    def _admin_create_user(self, request: _Json) -> _Json:
        """Create an account with a start password. The gate lets this through without a look, so nobody asks it."""
        email = self._email_of(request)
        user = self._users.get(email)
        if request.get("MessageAction") == "RESEND":
            if user is None:
                raise CognitoError("UserNotFound", "User does not exist.")
            if not user.has_start_password:
                raise CognitoError("UnsupportedUserState", "Resend not possible. The user has a password already.")
        elif user:
            raise CognitoError("UsernameExists", "User account already exists")
        else:
            user = _User(email, START_PASSWORD, confirmed=True, has_start_password=True)
            self._users[email] = user
        return {"User": {"Username": user.sub, "Enabled": True, "UserStatus": "FORCE_CHANGE_PASSWORD"}}

    def _describe_user_pool(self, request: _Json) -> _Json:
        return {"UserPool": {"Id": request["UserPoolId"], "EstimatedNumberOfUsers": len(self._users)}}

    def _delete_user(self, request: _Json) -> _Json:
        del self._users[self._signed_in(request).user.email]
        return {}

    _OPERATIONS = {  # noqa: RUF012
        "InitiateAuth": _initiate_auth,
        "RespondToAuthChallenge": _respond_to_auth_challenge,
        "GetTokensFromRefreshToken": _get_tokens_from_refresh_token,
        "SignUp": _sign_up,
        "ConfirmSignUp": _confirm_sign_up,
        "ResendConfirmationCode": _resend_confirmation_code,
        "ForgotPassword": _forgot_password,
        "ConfirmForgotPassword": _confirm_forgot_password,
        "ChangePassword": _change_password,
        "GetUser": _get_user,
        "UpdateUserAttributes": _update_user_attributes,
        "VerifyUserAttribute": _verify_user_attribute,
        "StartWebAuthnRegistration": _start_web_authn_registration,
        "CompleteWebAuthnRegistration": _complete_web_authn_registration,
        "ListWebAuthnCredentials": _list_web_authn_credentials,
        "DeleteWebAuthnCredential": _delete_web_authn_credential,
        "RevokeToken": _revoke_token,
        "GlobalSignOut": _global_sign_out,
        "DeleteUser": _delete_user,
        "AdminCreateUser": _admin_create_user,
        "DescribeUserPool": _describe_user_pool,
    }
