"""Play the story of `tests/vectors/scenario.json` against the local API and record it for ZAP as a HAR file.

So ZAP knows every kind of request with real ids, bodies and tokens, and no second description of the API is needed.
"""

import json
import sys
from http import HTTPStatus
from http.client import HTTPConnection
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urlsplit

sys.path.insert(0, str(Path(__file__).parents[2]))
from services.api.local import ORIGIN
from services.api.local.cognito import CODE
from services.api.tests.api.test_scenario import STORY, send

PASSWORD = "at least 12 characters"  # noqa: S105


class Answer:
    """What came back."""

    def __init__(self, status: int, content: bytes) -> None:
        """Read the body, if there is one."""
        self.status = status
        self.body = json.loads(content) if content else None


class Recorder:
    """Sends requests and remembers each with its answer."""

    def __init__(self) -> None:
        """Start with an empty record."""
        self.entries: list[dict[str, Any]] = []
        self._connection = HTTPConnection(urlsplit(ORIGIN).netloc)

    def send(self, method: str, path: str, headers: dict[str, str], body: object) -> Answer:
        """Send a request with a JSON body."""
        headers = {"content-type": "application/json", **headers}
        text = "" if body is None else json.dumps(body)
        self._connection.request(method, path, text.encode(), headers)
        response = self._connection.getresponse()
        content = response.read()
        self.entries.append(
            {
                "startedDateTime": "2026-01-01T00:00:00Z",
                "time": 0,
                "cache": {},
                "timings": {"send": 0, "wait": 0, "receive": 0},
                "request": {
                    "method": method,
                    "url": ORIGIN + path,
                    "httpVersion": "HTTP/1.1",
                    "headers": _pairs({"host": urlsplit(ORIGIN).netloc, **headers}),
                    "queryString": [],
                    "cookies": [],
                    "postData": {"mimeType": "application/json", "text": text},
                    "headersSize": -1,
                    "bodySize": len(text),
                },
                "response": {
                    "status": response.status,
                    "statusText": response.reason,
                    "httpVersion": "HTTP/1.1",
                    "headers": _pairs(dict(response.getheaders())),
                    "cookies": [],
                    "redirectURL": "",
                    "content": {
                        "size": len(content),
                        "mimeType": response.getheader("content-type", ""),
                        "text": content.decode(),
                    },
                    "headersSize": -1,
                    "bodySize": len(content),
                },
            },
        )
        return Answer(response.status, content)


def _pairs(headers: dict[str, str]) -> list[dict[str, str]]:
    return [{"name": name, "value": value} for name, value in headers.items()]


class Person:
    """Somebody who has signed in."""

    def __init__(self, recorder: Recorder, name: str) -> None:
        """Create an account and keep its token."""
        self._recorder = recorder
        user = {"ClientId": "local", "Username": f"{name}@example.com"}
        self._sign_in("SignUp", {**user, "Password": PASSWORD})
        self._sign_in("ConfirmSignUp", {**user, "ConfirmationCode": CODE})
        login = {"USERNAME": user["Username"], "PASSWORD": PASSWORD}
        tokens = self._sign_in(
            "InitiateAuth",
            {"ClientId": "local", "AuthFlow": "USER_PASSWORD_AUTH", "AuthParameters": login},
        )
        self._token = tokens["AuthenticationResult"]["AccessToken"]

    def _sign_in(self, operation: str, body: object) -> Any:  # noqa: ANN401
        target = f"AWSCognitoIdentityProviderService.{operation}"
        answer = self._recorder.send("POST", "/auth/", {"x-amz-target": target}, body)
        if answer.status != HTTPStatus.OK:
            raise RuntimeError(operation, answer.body)
        return answer.body

    def call(self, method: str, path: str, body: object = None, **query: object) -> Answer:
        """Send a request to the API."""
        path = f"{path}?{urlencode(query)}" if query else path
        return self._recorder.send(method, path, {"authorization": f"Bearer {self._token}"}, body)


def record() -> list[dict[str, Any]]:
    """Play the story until somebody deletes their account: ZAP goes on where it stops."""
    recorder = Recorder()
    people: dict[str, Person] = {}
    code = ""
    for step in STORY["steps"]:
        if step["operation"] == "deleteAccount":
            break
        if step["as"] not in people:
            people[step["as"]] = Person(recorder, step["as"])
        args = [code if arg == "$code" else arg for arg in step["args"]]
        answer = send(people[step["as"]], step["operation"], args)
        if step["operation"] == "getInvite" and answer.status == HTTPStatus.OK:
            code = answer.body["code"]
    return recorder.entries


if __name__ == "__main__":
    har = {"log": {"version": "1.2", "creator": {"name": "FairBuddy", "version": "1"}, "entries": record()}}
    Path(sys.argv[1]).write_text(json.dumps(har), encoding="utf-8")
