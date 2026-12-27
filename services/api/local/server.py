"""The local API on port 4174: sign-in, images, and the real Lambda handler on an emulated table and bucket."""

import base64
import contextlib
import json
import os
import re
import sys
import time
import uuid
from dataclasses import dataclass, field
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from typing import TYPE_CHECKING, Any, ClassVar, cast
from urllib.parse import parse_qsl, unquote, urlsplit

from . import BUCKET, ORIGIN, PORT, REGION, cloud

# isort: split
from botocore.exceptions import ClientError
from fairbuddy_api import clock, gate, notify, store, webpush
from fairbuddy_api.main import lambda_handler
from moto import mock_aws

from .cognito import Cognito, CognitoError, read_token

if TYPE_CHECKING:
    from collections.abc import Mapping

    from aws_lambda_powertools.utilities.typing import LambdaContext

SITES = {"http://localhost:3000", "http://localhost:4173"}
_BUCKET_URL = f"https://{BUCKET}.s3.{REGION}.amazonaws.com"
_AUTH, _IMAGES = {"/auth", "/auth/"}, "/images/"
_PUSHES, _MAILS, _ACCESS = "/_pushes", "/_mails", "/_access"


@dataclass
class Context:
    """What Lambda tells the handler about itself."""

    aws_request_id: str = field(default_factory=lambda: str(uuid.uuid4()))
    function_name: str = "fairbuddy-local"
    memory_limit_in_mb: int = 1024
    invoked_function_arn: str = f"arn:aws:lambda:{REGION}:123456789012:function:fairbuddy-local"

    @staticmethod
    def get_remaining_time_in_millis() -> int:
        """Return the time limit of the API."""
        return 10_000


@dataclass
class Reply:
    """What goes back to the browser."""

    status: int
    body: bytes = b""
    headers: dict[str, str] = field(default_factory=dict)

    @classmethod
    def json(cls, status: int, body: object) -> Reply:
        """Return a reply with a JSON body."""
        return cls(status, json.dumps(body).encode(), {"Content-Type": "application/json"})


def _read_form(content_type: str, body: bytes) -> dict[str, bytes]:
    """Split a multipart form into its fields. The file is one of them."""
    boundary = b"--" + content_type.partition("boundary=")[2].strip('"').encode()
    fields = {}
    for part in body.split(boundary)[1:-1]:
        head, _, content = part.partition(b"\r\n\r\n")
        name = re.search(rb'name="([^"]*)"', head)
        if name:
            fields[name[1].decode()] = content.removesuffix(b"\r\n")
    return fields


class Cloud:
    """Everything behind the port."""

    def __init__(self) -> None:
        """Start empty."""
        self.cognito = Cognito(pre_sign_up=self._ask_the_gate)
        self._pushes: list[dict[str, Any]] = []
        # Nothing may leave this machine, and tests can read what is not encrypted.
        setattr(webpush, "send", self._keep_push)  # noqa: B010
        # The resolver of Powertools keeps the current event on itself, so requests go through one by one.
        self._lock = Lock()

    def answer(self, method: str, url: str, headers: dict[str, str], body: bytes) -> Reply:
        """Pass a request on to the part of the cloud that it is for."""
        path = urlsplit(url).path
        if method == "OPTIONS":
            return Reply(HTTPStatus.NO_CONTENT)
        if path in _AUTH:
            # Outside the lock: deleting an account calls this while the handler still runs.
            return self._sign_in(headers, body)
        with self._lock:
            if path.startswith(_IMAGES):
                if method == "POST":
                    return self._upload(headers, body)
                return self._show(path, urlsplit(url).query)
            if path in {_PUSHES, _MAILS, _ACCESS}:
                return self._help_tests(path, body)
            reply = self._handle(method, url, headers, body)
            # In AWS the stream calls this Lambda, some seconds later.
            notify.lambda_handler({"Records": cloud.take_changes()}, cast("LambdaContext", Context()))
            return reply

    @staticmethod
    def _set_limit(limit: int | None) -> None:
        """Limit the accounts like `fairbuddy:maxAccounts`, or let everybody in. The emails of today no longer count."""
        os.environ.pop("ACCOUNT_LIMIT", None)
        if limit:
            os.environ["ACCOUNT_LIMIT"] = str(limit)
        store.remove_all([store.mails_key(clock.today().isoformat()), store.warned_key()])

    def _ask_the_gate(self, event: dict[str, Any]) -> None:
        """Call the gate, which is there only when the accounts are limited."""
        if "ACCOUNT_LIMIT" in os.environ:
            with self._lock:
                gate.lambda_handler(event, cast("LambdaContext", Context()))

    def _help_tests(self, path: str, body: bytes) -> Reply:
        """Say what would have left this machine since the last time somebody asked, or limit the accounts."""
        if path == _ACCESS:
            self._set_limit(json.loads(body)["limit"])
            return Reply(HTTPStatus.NO_CONTENT)
        if path == _MAILS:
            return Reply.json(HTTPStatus.OK, cloud.take_mails())
        pushes, self._pushes = self._pushes, []
        return Reply.json(HTTPStatus.OK, pushes)

    def _keep_push(self, device: Mapping[str, str], text: bytes) -> int:
        self._pushes.append({"endpoint": device["endpoint"], "payload": json.loads(text)})
        return HTTPStatus.CREATED

    def _sign_in(self, headers: dict[str, str], body: bytes) -> Reply:
        operation = headers.get("x-amz-target", "").rpartition(".")[2]
        try:
            return Reply.json(HTTPStatus.OK, self.cognito.call(operation, json.loads(body)))
        except CognitoError as error:
            return Reply.json(HTTPStatus.BAD_REQUEST, {"__type": error.kind, "message": str(error)})

    @staticmethod
    def _upload(headers: dict[str, str], body: bytes) -> Reply:
        """Take a presigned form and hold it to the policy that came with it, like S3."""
        form = _read_form(headers.get("content-type", ""), body)
        policy = json.loads(base64.b64decode(form["policy"]))
        for condition in policy["conditions"]:
            if isinstance(condition, list):
                _, least, most = condition
                if not least <= len(form["file"]) <= most:
                    return Reply(HTTPStatus.BAD_REQUEST, b"<Error><Code>EntityTooLarge</Code></Error>")
            elif any(form.get(name, b"").decode() != value for name, value in condition.items() if name != "bucket"):
                return Reply(HTTPStatus.FORBIDDEN, b"<Error><Code>AccessDenied</Code></Error>")
        cloud.s3.put_object(
            Bucket=BUCKET,
            Key=form["key"].decode(),
            Body=form["file"],
            ContentType=form["Content-Type"].decode(),
        )
        return Reply(HTTPStatus.NO_CONTENT)

    @staticmethod
    def _show(path: str, query: str) -> Reply:
        """Send an image to whoever has a signed address."""
        if "X-Amz-Signature=" not in query:
            return Reply(HTTPStatus.FORBIDDEN, b"<Error><Code>AccessDenied</Code></Error>")
        try:
            image = cloud.s3.get_object(Bucket=BUCKET, Key=unquote(path.removeprefix(_IMAGES)))
        except ClientError:
            return Reply(HTTPStatus.NOT_FOUND, b"<Error><Code>NoSuchKey</Code></Error>")
        kept = {"Content-Type": image["ContentType"], "Cache-Control": image.get("CacheControl", "")}
        return Reply(HTTPStatus.OK, image["Body"].read(), kept)

    @staticmethod
    def _handle(method: str, url: str, headers: dict[str, str], body: bytes) -> Reply:
        """Check the token and call the Lambda, like API Gateway."""
        parts = urlsplit(url)
        path = unquote(parts.path)
        claims = read_token(headers.get("authorization", "").removeprefix("Bearer "), time.time())
        if claims is None and not path.startswith("/public/"):
            return Reply.json(HTTPStatus.UNAUTHORIZED, {"message": "Unauthorized"})
        event = {
            "version": "2.0",
            "routeKey": "$default",
            "rawPath": path,
            "rawQueryString": parts.query,
            # Without "accept-encoding" the answer is plain, so that addresses in it can be changed.
            "headers": {name: value for name, value in headers.items() if name != "accept-encoding"},
            "queryStringParameters": dict(parse_qsl(parts.query, keep_blank_values=True)),
            "requestContext": {
                "http": {"method": method, "path": path},
                "requestId": str(uuid.uuid4()),
                "stage": "$default",
                **({"authorizer": {"jwt": {"claims": claims, "scopes": None}}} if claims else {}),
            },
            "body": base64.b64encode(body).decode(),
            "isBase64Encoded": True,
        }
        answer = lambda_handler(event, cast("LambdaContext", Context()))
        text = answer["body"].replace(_BUCKET_URL, f"{ORIGIN}/images") if answer["body"] else ""
        return Reply(answer["statusCode"], text.encode(), answer["headers"])


class Handler(BaseHTTPRequestHandler):
    """Speaks HTTP with the browser."""

    protocol_version = "HTTP/1.1"
    cloud: ClassVar[Cloud]

    def _reply(self) -> None:
        body = self.rfile.read(int(self.headers.get("content-length") or 0))
        headers = {name.lower(): value for name, value in self.headers.items()}
        reply = self.cloud.answer(self.command, self.path, headers, body)
        self.send_response(reply.status)
        for name, value in {**reply.headers, **self._cors(headers)}.items():
            self.send_header(name, value)
        if reply.status != HTTPStatus.NO_CONTENT:
            self.send_header("Content-Length", str(len(reply.body)))
        self.end_headers()
        self.wfile.write(reply.body)

    def _cors(self, headers: dict[str, str]) -> dict[str, str]:
        if headers.get("origin") not in SITES:
            return {}
        return {
            "Access-Control-Allow-Origin": headers["origin"],
            "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE",
            "Access-Control-Allow-Headers": "authorization, content-type, x-amz-target",
            "Access-Control-Expose-Headers": "retry-after",
            "Access-Control-Max-Age": "7200",
            "Vary": "Origin",
        }

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = _reply  # noqa: N815

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        """Stay quiet: paths contain the codes of invitations."""


class Server(ThreadingHTTPServer):
    """Handles every connection in a thread of its own."""

    # A browser that leaves must not keep the server from stopping.
    daemon_threads = True

    def handle_error(self, request: Any, client_address: Any) -> None:  # noqa: ANN401
        """Say nothing when a browser did not wait for its answer."""
        if not isinstance(sys.exception(), ConnectionError):
            super().handle_error(request, client_address)


def main() -> None:
    """Serve until somebody stops it."""
    with mock_aws():
        cloud.create()
        Handler.cloud = Cloud()
        with Server(("127.0.0.1", PORT), Handler) as server:
            print(f"FairBuddy runs at {ORIGIN}. Everything is gone after a restart.", flush=True)  # noqa: T201
            with contextlib.suppress(KeyboardInterrupt):
                server.serve_forever()


if __name__ == "__main__":
    main()
