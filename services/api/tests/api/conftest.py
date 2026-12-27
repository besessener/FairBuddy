"""People who talk to the real Lambda handler, on an emulated table and bucket."""
# ruff: noqa: INP001, S101

import base64
import gzip
import json
import re
import sys
from collections import Counter, defaultdict
from copy import copy, deepcopy
from dataclasses import dataclass, field
from functools import cache
from itertools import count
from pathlib import Path
from typing import TYPE_CHECKING, Any, cast

import botocore.client
import pytest
from botocore.validate import ParamValidator
from moto import mock_aws
from moto.core import DEFAULT_ACCOUNT_ID as ACCOUNT_ID
from moto.core import responses
from moto.core.serialize import AttributePicker
from moto.dynamodb.models import dynamodb_backends
from moto.dynamodb.models.dynamo_type import Item, LimitedSizeDict
from moto.dynamodb.models.table import Table
from moto.s3.models import s3_backends

# The local cloud comes before the API: it takes away every way to a real account.
sys.path.insert(0, str(Path(__file__).parents[4]))
from services.api.local import BUCKET, REGION, TABLE, cloud
from services.api.local.cognito import Cognito, CognitoError

# isort: split
from fairbuddy_api import clock, entries, images, store
from fairbuddy_api.main import lambda_handler

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator, Sequence

    from aws_lambda_powertools.utilities.typing import LambdaContext


def _copy_item(item: Item) -> Item:
    twin = copy(item)
    twin.attrs = LimitedSizeDict.__new__(LimitedSizeDict)
    dict.update(twin.attrs, item.attrs)
    return twin


def _copy_table(self: Table, _memo: dict[int, Any]) -> Table:
    """Copy only what can change: the lists of items and their attributes, whose values never do so in place."""
    twin = copy(self)
    twin.items = defaultdict(dict)
    for pk, items in self.items.items():
        twin.items[pk] = {sk: _copy_item(item) for sk, item in items.items()}
    if self.stream_shard:
        twin.stream_shard = copy(self.stream_shard)
        twin.stream_shard.items = [*self.stream_shard.items]
    return twin


# Short cuts that save half of the time. A transaction copies the whole table several times. Every request lists the
# methods of the same class. And {"S": "text"} has no other keys, so there is no need to search it for their aliases.
setattr(Table, "__deepcopy__", _copy_table)  # noqa: B010
setattr(responses, "method_names_from_class", cache(responses.method_names_from_class))  # noqa: B010
_pick = AttributePicker.__call__
AttributePicker.__call__ = lambda self, context: (
    context.obj.get(context.key)
    if type(context.obj) is dict and context.obj.keys() <= {"S", "N"}
    else _pick(self, context)
)

NOON = 1_781_524_800_000  # 2026-06-15T12:00:00Z
DAY_MS = 86_400_000


def draw_jpeg(width: int = 256, height: int = 256) -> bytes:
    """Return the start of a JPEG, which is all that the server looks at."""
    frame = bytes([8, *height.to_bytes(2), *width.to_bytes(2), 1, 1, 0x11, 0])
    parts = ((0xE0, b"JFIF\0\1\2\0\0\1\0\1\0\0"), (0xDB, bytes(65)), (0xC0, frame), (0xDA, bytes(6)))
    return b"\xff\xd8" + b"".join(bytes([0xFF, kind, *(len(it) + 2).to_bytes(2)]) + it for kind, it in parts)


@dataclass
class Context:
    """What Lambda tells the handler about itself."""

    function_name: str = "fairbuddy-api"
    memory_limit_in_mb: int = 1024
    invoked_function_arn: str = "arn:aws:lambda:eu-central-1:123456789012:function:fairbuddy-api"
    aws_request_id: str = "request-id"
    left_ms: list[int] = field(default_factory=list)

    def get_remaining_time_in_millis(self) -> int:
        """Return the prepared times one by one, then always plenty."""
        return self.left_ms.pop(0) if self.left_ms else 10_000


@dataclass
class Answer:
    """What the browser gets."""

    status: int
    body: Any
    headers: dict[str, str]

    @property
    def code(self) -> str:
        """The code of an error."""
        return self.body["error"]["code"]

    @property
    def fields(self) -> dict[str, str]:
        """What is wrong with which field."""
        return {problem["path"]: problem["code"] for problem in self.body["error"]["fields"]}


@dataclass
class Person:
    """Somebody with an account."""

    user: str | None
    signed_in: int = NOON // 1000

    @property
    def claims(self) -> dict[str, str | None]:
        """What the token says. API Gateway passes on numbers as texts."""
        return {"sub": self.user, "auth_time": str(self.signed_in)}

    def send(self, method: str, path: str, raw: str | None = None, **query: object) -> Answer:
        """Send a request as API Gateway passes it on."""
        event = {
            "version": "2.0",
            "routeKey": f"{method} /{{proxy+}}",
            "rawPath": path,
            "headers": {"authorization": f"Bearer token-of-{self.user}"},
            "queryStringParameters": {key: str(value) for key, value in query.items()},
            "requestContext": {
                "http": {"method": method, "path": path},
                "requestId": "correlation-id",
                "stage": "$default",
                **({"authorizer": {"jwt": {"claims": self.claims}}} if self.user else {}),
            },
            "body": raw,
        }
        return self.receive(event)

    @staticmethod
    def receive(event: dict[str, Any]) -> Answer:
        """Let the Lambda answer an event."""
        answer = lambda_handler(event, cast("LambdaContext", Context()))
        body = answer["body"]
        if answer["isBase64Encoded"]:
            body = gzip.decompress(base64.b64decode(body)).decode()
        return Answer(answer["statusCode"], json.loads(body) if body else None, answer["headers"])

    def call(self, method: str, path: str, body: object = None, **query: object) -> Answer:
        """Send a request with a JSON body."""
        return self.send(method, path, None if body is None else json.dumps(body), **query)

    def get(self, path: str, **query: object) -> Any:  # noqa: ANN401
        """Read something that exists."""
        return self.expect(200, self.call("GET", path, **query))

    def post(self, path: str, body: object = None, status: int = 201) -> Any:  # noqa: ANN401
        """Create something."""
        return self.expect(status, self.call("POST", path, body))

    def put(self, path: str, body: object) -> Any:  # noqa: ANN401
        """Replace something."""
        return self.expect(200, self.call("PUT", path, body))

    def patch(self, path: str, body: object, status: int = 200) -> Any:  # noqa: ANN401
        """Change something."""
        return self.expect(status, self.call("PATCH", path, body))

    def delete(self, path: str, status: int = 200, **query: object) -> Any:  # noqa: ANN401
        """Delete something."""
        return self.expect(status, self.call("DELETE", path, **query))

    @staticmethod
    def expect(status: int, answer: Answer) -> Any:  # noqa: ANN401
        """Return the body of a success."""
        assert answer.status == status, answer
        assert answer.headers["Cache-Control"] == "no-store"
        return answer.body


class World:
    """An empty cloud, a clock that stands still, and what tests need again and again."""

    def __init__(self, patch: pytest.MonkeyPatch) -> None:
        """Throw away what the last test left. That is much faster than a new table for every test."""
        self.patch, self.ms = patch, NOON
        self._numbers = count(1)
        self.table.clear()
        self.changes()
        cloud.take_mails()
        s3_backends[ACCOUNT_ID]["aws"].buckets[BUCKET].keys.clear()

    @staticmethod
    def changes() -> dict[str, Any]:
        """Return what has happened since the last time as the stream passes it on."""
        return {"Records": cloud.take_changes()}

    @property
    def table(self) -> dict[str, dict[str, Any]]:
        """The items by partition and sort key. A transaction that fails replaces the whole table."""
        return dynamodb_backends[ACCOUNT_ID][REGION].tables[TABLE].items

    @staticmethod
    def run(event: dict[str, Any], *left_ms: int) -> dict[str, Any]:
        """Call the Lambda like the scheduler."""
        return lambda_handler(event, cast("LambdaContext", Context(left_ms=list(left_ms))))

    def pass_days(self, days: float) -> None:
        """Move the clock."""
        self.ms += int(days * DAY_MS)

    def id(self, kind: str = "THNG") -> str:
        """Return a new id that is easy to read in a failure."""
        return f"01J{kind}{next(self._numbers):019}"

    def account(self, name: str) -> Person:
        """Return somebody who has signed up and done nothing yet."""
        return Person(f"sub-of-{name.lower()}")

    def person(self, name: str, **changes: object) -> Person:
        """Return somebody with a profile."""
        person = self.account(name)
        profile = {"name": name, "emoji": "🦊", "color": "sky", "currency": "EUR", "hidden": [], **changes}
        store.transact([store.put_item(store.new_item(store.profile_key(f"{person.user}"), data=profile))])
        return person

    def group(self, owner: Person, *others: str, **changes: object) -> Team:
        """Return a group with open spots for the others."""
        spots = {name: self.id("MEMB") for name in ("Ada", *others)}
        group_id = self.id("GRQP")
        wanted = {
            "id": group_id,
            "name": "Lisbon",
            "emoji": "🏖️",
            "color": "coral",
            "currency": "EUR",
            "me": {"id": spots["Ada"], "name": "Ada"},
            "members": [{"id": spots[name], "name": name} for name in others],
        }
        owner.post("/groups", {**wanted, **changes})
        return Team(self, owner, f"/groups/{group_id}", group_id, spots)

    def upload(self, group_id: str, image_id: str, content: bytes = b"") -> str:
        """Put an image where the browser uploads it."""
        cloud.s3.put_object(Bucket=BUCKET, Key=f"pending/{group_id}/{image_id}.jpg", Body=content or draw_jpeg())
        return image_id

    def upload_face(self, person: Person, image_id: str = "", content: bytes = b"") -> str:
        """Put a photo of somebody where the browser uploads it."""
        return self.upload(images.face_folder(f"{person.user}"), image_id or self.id("FMAG"), content)

    def images(self) -> list[str]:
        """Return the keys of all images."""
        found = cloud.s3.list_objects_v2(Bucket=BUCKET)
        return [image["Key"] for image in found.get("Contents", [])]

    def dump(self) -> list[Any]:
        """Return the whole table, to prove that nothing was written."""
        found = [item.to_json()["Attributes"] for items in self.table.values() for item in items.values()]
        return sorted(found, key=lambda item: (item["pk"]["S"], item["sk"]["S"]))

    @staticmethod
    def stored(key: store.Key) -> Any:  # noqa: ANN401
        """Return an item that is there."""
        item = store.get(key)
        assert item
        return item

    def meanwhile(self, rival: Callable[[], object], times: int = 1) -> None:
        """Let somebody else act between the last read and the write of the next request."""
        write = store.transact
        left = [rival] * times

        def interrupted(actions: Sequence[store.Action]) -> None:
            act = left.pop()
            self.patch.setattr(store, "transact", write)
            act()
            if left:
                self.patch.setattr(store, "transact", interrupted)
            write(actions)

        self.patch.setattr(store, "transact", interrupted)

    def items(self, prefix: str = "") -> list[str]:
        """Return the keys of all items."""
        keys = [f"{item['pk']['S']} {item['sk']['S']}" for item in self.dump()]
        return [key for key in keys if key.startswith(prefix)]


@dataclass
class Team:
    """A group and its people."""

    world: World
    owner: Person
    path: str
    id: str
    spots: dict[str, str]

    def join(self, name: str, person: Person | None = None) -> Person:
        """Give an open spot to somebody with an account."""
        joiner = person or self.world.person(name)
        code = self.owner.post(f"{self.path}/invite", {"reset": False}, 200)["code"]
        joiner.post(f"/invites/{code}/join", {"claim": self.spots[name]}, 200)
        return joiner

    def expense(self, amount: int = 3000, payer: str = "Ada", people: str = "", **changes: object) -> dict[str, Any]:
        """Return an expense, by default for everybody."""
        names = people.split() or list(self.spots)
        return {
            "id": self.world.id("ENTR"),
            "kind": "expense",
            "title": "Dinner",
            "category": "food",
            "note": "",
            "date": "2026-06-10",
            "amount": amount,
            "currency": "EUR",
            "rate": None,
            "baseAmount": amount,
            "payers": {self.spots[payer]: amount},
            "split": {"mode": "equal", "members": [self.spots[name] for name in names]},
            "method": None,
            **changes,
        }

    def payment(self, payer: str, to: str, amount: int, **changes: object) -> dict[str, Any]:
        """Return a payment."""
        shape = {
            "kind": "payment",
            "title": "",
            "category": None,
            "split": {"mode": "exact", "values": {self.spots[to]: amount}},
            "method": "cash",
        }
        return {**self.expense(amount, payer), **shape, **changes}

    def rule(self, payer: str = "Ada", people: str = "", **changes: object) -> dict[str, Any]:
        """Return a monthly rule that is not due yet, by default for everybody."""
        names = people.split() or list(self.spots)
        template = {
            "title": "Rent",
            "note": "",
            "category": "home",
            "amount": 3000,
            "payers": {self.spots[payer]: 3000},
            "split": {"mode": "equal", "members": [self.spots[name] for name in names]},
        }
        rule = {"id": self.world.id("RENT"), "every": "month", "start": "2026-07-01", "end": None, "template": template}
        return {**rule, **changes}

    def add(self, entry: dict[str, Any] | None = None, by: Person | None = None) -> dict[str, Any]:
        """Send an entry and return it as it is stored."""
        return (by or self.owner).post(f"{self.path}/entries", entry or self.expense())["entry"]

    def read(self, by: Person | None = None) -> dict[str, Any]:
        """Return the group."""
        return (by or self.owner).get(self.path)["group"]

    def member(self, name: str, by: Person | None = None) -> dict[str, Any]:
        """Return a member of the group."""
        members = {member["id"]: member for member in self.read(by)["members"]}
        return members[self.spots[name]]

    def balances(self) -> dict[str, int]:
        """Return balances by name."""
        balances = {member["id"]: member["balance"] for member in self.read()["members"]}
        return {name: balances[i] for name, i in self.spots.items() if i in balances}

    def waiting(self, by: Person) -> tuple[int, int]:
        """Return how many payments somebody has to confirm: on the start page and in the group."""
        (shown,) = [group for group in by.get("/home")["groups"] if group["id"] == self.id]
        return shown["toConfirm"], self.read(by)["toConfirm"]

    def last_record(self) -> dict[str, Any]:
        """Return what happened last."""
        return self.owner.get(f"{self.path}/activity", limit=1)["items"][0]

    def activity(self) -> list[str]:
        """Return what happened, oldest first."""
        records = self.owner.get(f"{self.path}/activity", limit=100)["items"]
        return [record["type"] for record in reversed(records)]

    def check_counters(self) -> None:
        """Compute all counters anew from the entries and compare."""
        header = self.world.stored(store.header_key(self.id))
        counters: Counter[str] = Counter()
        for item in store.of_group(self.id, "EXP"):
            counters.update(entries.counters(item))
        stored = {name: value for name, value in header.items() if re.match("bal#|use#|wait#|entries", name) and value}
        assert stored == {name: value for name, value in counters.items() if value}
        assert sum(value for name, value in stored.items() if name.startswith("bal#")) == 0


@pytest.fixture(scope="session")
def _cloud() -> Iterator[None]:
    with mock_aws():
        cloud.create()
        yield


@pytest.fixture(scope="module")
def empty_world(_cloud: None) -> Iterator[Callable[[], World]]:
    """Return a function that starts with nothing, for tests that do so many times."""
    transact = store.transact
    with pytest.MonkeyPatch.context() as patch:

        def start() -> World:
            world = World(patch)
            patch.setattr(clock, "now_ms", lambda: world.ms)
            patch.setattr("time.sleep", lambda _: None)
            patch.setattr(store, "transact", transact)  # Undoes what `meanwhile` leaves behind.
            return world

        yield start


@pytest.fixture
def world(empty_world: Callable[[], World]) -> World:
    """Start with nothing."""
    return empty_world()


@pytest.fixture
def ada(world: World) -> Person:
    """Return the person who owns the group of most tests."""
    return world.person("Ada")


@pytest.fixture(scope="session")
def first_team() -> dict[str, Any]:
    """Return a place to keep the table of the first `team`."""
    return {}


@pytest.fixture
def team(world: World, ada: Person, first_team: dict[str, Any]) -> Team:
    """Return a group of Ada with open spots for Ben and Mia. Only the first test has to make it."""
    if not first_team:
        made = world.group(ada, "Ben", "Mia")
        first_team.update(table=deepcopy(world.table), id=made.id, spots=made.spots)
        return made
    world.table.update(deepcopy(first_team["table"]))
    group_id, spots = first_team["id"], dict(first_team["spots"])
    for _ in (group_id, *spots):
        world.id()
    return Team(world, ada, f"/groups/{group_id}", group_id, spots)


@pytest.fixture
def sign_in_deleted(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    """Let Cognito know every token and delete users, and return the tokens it got for that."""
    tokens = []

    def answer(self: object, operation: str, arguments: dict[str, Any]) -> dict[str, Any]:
        if operation not in {"GetUser", "DeleteUser"}:
            return call(self, operation, arguments)
        if operation == "DeleteUser":
            tokens.append(arguments["AccessToken"])
        return {}

    call = botocore.client.BaseClient._make_api_call  # noqa: SLF001
    monkeypatch.setattr(botocore.client.BaseClient, "_make_api_call", answer)
    return tokens


class Site:
    """A site with a limited number of accounts: Cognito, the emails to its owner, and what may fail."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        """Let the API and the gate talk to the stand-in instead of AWS."""
        self._patch, self.cognito = monkeypatch, Cognito()
        self.calls: list[tuple[str, dict[str, Any]]] = []
        # For each operation how many seconds its client waits for an answer, and how often it asks.
        self.patience: dict[str, tuple[int, int]] = {}
        # An error for the next calls of an operation.
        self.failing: dict[str, Exception] = {}
        call = botocore.client.BaseClient._make_api_call  # noqa: SLF001

        def answer(client: Any, operation: str, request: dict[str, Any]) -> dict[str, Any]:  # noqa: ANN401
            config = client.meta.config
            self.patience[operation] = (config.read_timeout, config.retries["total_max_attempts"])
            if operation in self.failing:
                raise self.failing[operation]
            if client.meta.service_model.service_name != "cognito-idp":
                return call(client, operation, request)
            shape = client.meta.service_model.operation_model(operation).input_shape
            assert not ParamValidator().validate(request, shape).has_errors()
            self.calls.append((operation, request))
            try:
                return self.cognito.call(operation, request)
            except CognitoError as error:
                body = {"Error": {"Code": error.kind, "Message": str(error)}}
                raise client.exceptions.from_code(error.kind)(body, operation) from error

        monkeypatch.setattr(botocore.client.BaseClient, "_make_api_call", answer)
        self.limit(100)

    def limit(self, most: int | None) -> None:
        """Allow so many accounts, or any number."""
        if most is None:
            self._patch.delenv("ACCOUNT_LIMIT")
        else:
            self._patch.setenv("ACCOUNT_LIMIT", str(most))

    def fill(self, number: int) -> None:
        """Create accounts."""
        for k in range(number):
            self.cognito.call("AdminCreateUser", {"Username": f"person.{k}@example.com"})

    @staticmethod
    def mails() -> list[dict[str, str]]:
        """Return the new emails to the owner."""
        return cloud.take_mails()


@pytest.fixture
def site(world: World, monkeypatch: pytest.MonkeyPatch) -> Site:  # noqa: ARG001
    """Return a site with room for 100 accounts, and nobody there."""
    return Site(monkeypatch)
