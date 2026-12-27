"""The local API over real HTTP, as a browser uses it."""
# ruff: noqa: PLR2004, S106

import json
import re
from http.client import HTTPConnection
from threading import Thread
from urllib.parse import urlsplit

import pytest
from fairbuddy_api import webpush

from services.api.local import ORIGIN
from services.api.local.cognito import START_PASSWORD
from services.api.local.server import Cloud, Handler, Server

from .conftest import draw_jpeg
from .test_access import DEVICE

SITE = {"origin": "http://localhost:4173"}
PROFILE = {"name": "Ada", "emoji": "🦊", "color": "sky", "currency": "EUR", "hidden": []}


@pytest.fixture(scope="module")
def port():
    with pytest.MonkeyPatch.context() as patch:
        # The local cloud puts a recorder there, which must not stay for other tests.
        patch.setattr(webpush, "send", webpush.send)
        Handler.cloud = Cloud()
        with Server(("127.0.0.1", 0), Handler) as server:
            Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
            yield server.server_port
            server.shutdown()


@pytest.fixture
def send(world, port, monkeypatch):  # noqa: ARG001
    """Return a function that sends one request."""
    monkeypatch.setenv("AUTH_URL", f"http://localhost:{port}/auth")

    def request(method, path, body=None, **headers):
        connection = HTTPConnection("127.0.0.1", port, timeout=5)
        sent = body if isinstance(body, bytes) or body is None else json.dumps(body).encode()
        connection.request(method, path, sent, {name.replace("_", "-"): text for name, text in headers.items()})
        answer = connection.getresponse()
        content = answer.read()
        connection.close()
        is_json = answer.headers.get("Content-Type") == "application/json"
        return answer.status, json.loads(content) if is_json else content, answer.headers

    return request


@pytest.fixture
def cognito(send):
    """Return a function that asks Cognito for something, as the site does."""

    def call(operation, **request):
        target = f"AWSCognitoIdentityProviderService.{operation}"
        return send("POST", "/auth/", request, x_amz_target=target)[1]

    return call


@pytest.fixture
def sign_in(cognito, world):
    """Sign somebody up, and return a function that signs them in and returns the token."""
    email = f"ada.{id(world)}@example.com"
    cognito("SignUp", ClientId="local", Username=email, Password="correct horse battery")
    cognito("ConfirmSignUp", ClientId="local", Username=email, ConfirmationCode="123456")
    given = {"USERNAME": email, "PASSWORD": "correct horse battery"}

    def start():
        answer = cognito("InitiateAuth", AuthFlow="USER_PASSWORD_AUTH", ClientId="local", AuthParameters=given)
        return answer.get("AuthenticationResult", {}).get("AccessToken")

    yield start
    if left := start():
        cognito("DeleteUser", AccessToken=left)


@pytest.fixture
def token(sign_in):
    """Sign somebody up and in."""
    return f"Bearer {sign_in()}"


def multipart(fields, content):
    parts = [
        f'--xyz\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n' for name, value in fields.items()
    ]
    head = '--xyz\r\nContent-Disposition: form-data; name="file"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'
    return "".join(parts).encode() + head.encode() + content + b"\r\n--xyz--\r\n"


def test_errors_of_the_sign_in(send):
    status, body, headers = send("POST", "/auth/", {}, x_amz_target="X.GetUser", **SITE)
    assert (status, body["__type"]) == (400, "InvalidParameterException")
    assert headers["Access-Control-Allow-Origin"] == SITE["origin"]


def test_the_browser_may_ask(send):
    asked = {**SITE, "access_control_request_method": "PUT"}
    for path in ("/me", "/auth/", "/images/"):
        status, _, headers = send("OPTIONS", path, **asked)
        assert status == 204
        assert headers["Access-Control-Allow-Methods"] == "GET, POST, PUT, PATCH, DELETE"
        assert headers["Access-Control-Allow-Headers"] == "authorization, content-type, x-amz-target"
    assert "Access-Control-Allow-Origin" not in send("OPTIONS", "/me", origin="https://example.com")[2]


def test_only_with_a_token(send, token):
    for headers in ({}, {"authorization": "Bearer x"}):
        assert send("GET", "/home", **headers)[:2] == (401, {"message": "Unauthorized"})
    assert send("GET", "/public/invites/" + "x" * 22)[1]["error"]["code"] == "invite_invalid"
    status, body, headers = send("PUT", "/me", PROFILE, authorization=token, accept_encoding="gzip", **SITE)
    assert (status, body) == (200, {**PROFILE, "imageId": None})
    assert headers["Access-Control-Expose-Headers"] == "retry-after"
    assert send("GET", "/activity?limit=0", authorization=token)[1]["error"]["fields"][0]["path"] == "limit"


def test_messages_stay_on_this_machine(world, send, token):
    assert send("PUT", "/me", PROFILE, authorization=token)[0] == 200
    assert send("PUT", "/me/push", DEVICE, authorization=token)[0] == 204
    ben = world.person("Ben")
    team = world.group(ben, "Mia")
    code = ben.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    assert send("POST", f"/invites/{code}/join", {"claim": team.spots["Mia"]}, authorization=token)[0] == 200
    assert send("GET", "/_pushes")[1] == []
    entry = ben.post(f"{team.path}/entries", team.expense())["entry"]
    # The next request, whatever it is for, passes on what the stream has to tell.
    assert send("GET", "/home", authorization=token)[0] == 200
    status, (one,), _ = send("GET", "/_pushes")
    assert (status, one["endpoint"], one["payload"]["web_push"]) == (200, DEVICE["endpoint"], 8030)
    assert one["payload"]["notification"]["body"] == "Ada added Dinner, €30.00\nFor you: −€15.00"  # noqa: RUF001
    assert one["payload"]["notification"]["tag"] == entry["id"]
    assert send("GET", "/_pushes")[1] == []


def test_a_limited_number_of_accounts(world, send, monkeypatch):
    """All of it over HTTP: the gate and the API ask the stand-in while it is answering."""
    monkeypatch.setenv("ACCOUNT_LIMIT", "")  # Puts back what the requests below change.
    eve = {"email": f"eve.{id(world)}@example.com", "name": "Eve"}

    def sign_up(email, **more):
        account = {"ClientId": "local", "Username": email, "Password": "correct horse battery", **more}
        return send("POST", "/auth/", account, x_amz_target="X.SignUp")[1]

    assert send("POST", "/_access", {"limit": 100})[0] == 204
    assert send("GET", "/public/access", **SITE)[1] == {"limit": 100, "isFull": False}
    assert sign_up(eve["email"])["message"] == "PreSignUp failed with error ACCESS_INVITE."
    team = world.group(world.person("Ada"), "Ben")
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    invited = {"ClientMetadata": {"invite": code}}
    assert "UserSub" in sign_up(f"ben.{id(world)}@example.com", **invited)

    assert send("POST", "/public/access", eve)[:2] == (202, {})
    (mail,) = send("GET", "/_mails")[1]
    assert send("GET", "/_mails")[1] == []
    assert mail.keys() == {"subject", "text"}
    (code,) = re.findall("/allow/#(.*)", mail["text"])
    assert send("POST", f"/public/access/{code}")[:2] == (200, {"sent": True})
    given = {"USERNAME": eve["email"], "PASSWORD": START_PASSWORD}
    start = {"AuthFlow": "USER_PASSWORD_AUTH", "ClientId": "local", "AuthParameters": given}
    asked = send("POST", "/auth/", start, x_amz_target="X.InitiateAuth")[1]
    assert asked["ChallengeName"] == "NEW_PASSWORD_REQUIRED"

    assert send("POST", "/_access", {"limit": 1})[0] == 204
    # A new limit is a new day: the emails so far no longer count.
    assert world.items("ACCESS#") == []
    assert send("GET", "/public/access")[1] == {"limit": 1, "isFull": True}
    assert sign_up(f"mia.{id(world)}@example.com", **invited)["message"] == "PreSignUp failed with error ACCESS_FULL."
    assert send("POST", "/_access", {"limit": None})[0] == 204
    assert send("GET", "/public/access")[1] == {"limit": None, "isFull": False}
    assert "UserSub" in sign_up(f"mia.{id(world)}@example.com")


def test_a_session_that_was_ended_cannot_delete_the_account(world, send, cognito, sign_in):
    """Its token still passes API Gateway. Were Cognito asked only at the end, everything else would be gone."""
    old = sign_in()
    mine = send("PUT", "/me", PROFILE, authorization=f"Bearer {old}")[1]
    cognito("GlobalSignOut", AccessToken=old)
    before = world.dump()
    status, body, _ = send("DELETE", "/me", authorization=f"Bearer {old}")
    assert (status, body["error"]["code"]) == (401, "unauthorized")
    assert world.dump() == before
    assert send("GET", "/home", authorization=f"Bearer {sign_in()}")[1]["profile"] == mine


def test_photos_and_the_end_of_an_account(world, send, token):
    send("PUT", "/me", PROFILE, authorization=token)
    group = {**PROFILE, "id": world.id("GRQP"), "me": {"id": world.id("MEMB"), "name": "Ada"}, "members": []}
    del group["hidden"]
    path = f"/groups/{group['id']}"
    assert send("POST", "/groups", group, authorization=token)[0] == 201

    _, wanted, _ = send("POST", f"{path}/images", authorization=token)
    upload = wanted["upload"]
    assert upload["url"].startswith(f"{ORIGIN}/images/")
    form = {"content_type": "multipart/form-data; boundary=xyz"}
    photo = draw_jpeg() + b"\r\n--photo\r\n\x00"

    def put(fields, content):
        return send("POST", urlsplit(upload["url"]).path, multipart(fields, content), **form)[0]

    assert put(upload["fields"], b"x" * 1_048_577) == 400
    assert put({**upload["fields"], "Content-Type": "text/html"}, photo) == 403
    assert put({**upload["fields"], "key": "images/other.jpg"}, photo) == 403
    assert put(upload["fields"], photo) == 204
    status, shown, _ = send("PUT", f"{path}/image", {"imageId": wanted["imageId"]}, authorization=token)
    assert status == 200
    url = urlsplit(shown["imageUrl"])
    status, content, headers = send("GET", f"{url.path}?{url.query}")
    assert (status, content, headers["Content-Type"]) == (200, photo, "image/jpeg")
    assert send("GET", url.path)[0] == 403
    assert send("GET", f"/images/nothing.jpg?{url.query}")[0] == 404

    _, wanted, _ = send("POST", "/me/images", authorization=token)
    upload = wanted["upload"]
    face = draw_jpeg()
    assert put(upload["fields"], b"x" * 65_537) == 400
    assert put(upload["fields"], face) == 204
    status, mine, _ = send("PUT", "/me/image", {"imageId": wanted["imageId"]}, authorization=token)
    assert (status, mine["imageId"]) == (200, wanted["imageId"])
    found = send("GET", f"/faces?ids={mine['imageId']}", authorization=token)[1]
    url = urlsplit(found["urls"][mine["imageId"]])
    status, content, headers = send("GET", f"{url.path}?{url.query}", **SITE)
    assert (status, content, headers["Access-Control-Allow-Origin"]) == (200, face, SITE["origin"])

    assert send("DELETE", "/me", authorization=token)[0] == 204
    assert send("GET", f"{url.path}?{url.query}")[0] == 404
    assert send("GET", "/home", authorization=token)[1]["error"]["code"] == "account_deleted"
