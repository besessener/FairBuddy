"""A stand-in for Cognito: the operations that the site uses, with the settings of infrastructure/cognito.py.

Users live in memory, the code in every email is 123456, and tokens are not signed.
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

if TYPE_CHECKING:
    from collections.abc import Callable

CODE = "123456"
SCOPE = "aws.cognito.signin.user.admin"
_ACCESS_SECONDS = 30 * 60
_REFRESH_SECONDS = 90 * 86_400
_GRACE_SECONDS = 30
_PASSWORD_LENGTH = 12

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
    # For what a code was sent and not used yet: "signup", "reset", or the new address.
    codes: set[str] = field(default_factory=set)


@dataclass
class _Session:
    """One sign-in: its refresh tokens replace each other, and all end together."""

    user: _User
    ends: float
    ended: bool = False


def _pack(part: _Json) -> str:
    return base64.urlsafe_b64encode(json.dumps(part).encode()).decode().rstrip("=")


def read_token(token: str, now: float) -> _Json | None:
    """Return the claims of an access token that has not expired. This is all that API Gateway looks at."""
    try:
        payload = token.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return claims if claims["exp"] > now and claims["scope"] == SCOPE else None
    except IndexError, KeyError, TypeError, ValueError:
        return None


class Cognito:
    """All users and sessions."""

    def __init__(self, clock: Callable[[], float] = time.time) -> None:
        """Start without users."""
        self._now = clock
        self._lock = Lock()
        self._users: dict[str, _User] = {}
        self._access: dict[str, _Session] = {}
        # A refresh token, and when it was replaced by a newer one.
        self._refresh: dict[str, tuple[_Session, float | None]] = {}

    def call(self, operation: str, request: _Json) -> _Json:
        """Answer one operation. Raises CognitoError."""
        answer = self._OPERATIONS.get(operation)
        if answer is None:
            raise CognitoError("UnknownOperation", operation)
        with self._lock:
            try:
                return answer(self, request)
            except KeyError as error:
                raise CognitoError("InvalidParameter", f"Missing required parameter {error}") from error

    # ------------------------------------------------------------ helpers

    def _find(self, request: _Json) -> _User | None:
        return self._users.get(request["Username"].lower())

    def _signed_in(self, request: _Json) -> _Session:
        token = request["AccessToken"]
        if read_token(token, self._now()) is None:
            raise CognitoError("NotAuthorized", "Invalid Access Token")
        session = self._access.get(json.loads(base64.urlsafe_b64decode(token.split(".")[1] + "=="))["jti"])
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
        claims = {"sub": session.user.sub, "exp": now + _ACCESS_SECONDS, "iat": now, "jti": token_id}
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

    # ------------------------------------------------------------ operations

    def _sign_up(self, request: _Json) -> _Json:
        email = request["Username"].lower()
        name, _, domain = email.partition("@")
        if not name or not domain:
            raise CognitoError("InvalidParameter", "Username should be an email.")
        self._check_password(request["Password"])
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
        if request["AuthFlow"] != "USER_PASSWORD_AUTH":
            raise CognitoError("InvalidParameter", f"{request['AuthFlow']} is not enabled for the client.")
        given = request["AuthParameters"]
        user = self._users.get(given["USERNAME"].lower())
        if user is None or user.password != given["PASSWORD"]:
            raise CognitoError("NotAuthorized", "Incorrect username or password.")
        if not user.confirmed:
            raise CognitoError("UserNotConfirmed", "User is not confirmed.")
        return {**self._tokens(_Session(user, self._now() + _REFRESH_SECONDS)), "ChallengeParameters": {}}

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

    def _delete_user(self, request: _Json) -> _Json:
        del self._users[self._signed_in(request).user.email]
        return {}

    _OPERATIONS = {  # noqa: RUF012
        "InitiateAuth": _initiate_auth,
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
        "RevokeToken": _revoke_token,
        "GlobalSignOut": _global_sign_out,
        "DeleteUser": _delete_user,
    }
