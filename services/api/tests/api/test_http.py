"""Bodies, queries, headers and errors, whatever the route."""
# ruff: noqa: PLR2004

import base64
import json

import pytest
from botocore.exceptions import ClientError, ConnectTimeoutError, EndpointConnectionError, ParamValidationError
from fairbuddy_api import store
from fairbuddy_api.main import logger


@pytest.mark.parametrize("raw", [None, "", "{", "nope", "[" * 5000, '"\ud800"'])
def test_what_is_not_json(ada, raw):
    answer = ada.send("PUT", "/me", raw)
    assert (answer.status, answer.code) == (400, "bad_json")
    assert answer.body["error"].keys() == {"code", "message", "fields", "current"}


@pytest.mark.parametrize("raw", ["[]", "null", "1", '"text"'])
def test_what_is_json_but_no_object(ada, raw):
    answer = ada.send("PUT", "/me", raw)
    assert (answer.status, answer.code, answer.fields) == (422, "invalid", {"": "type"})


@pytest.mark.parametrize(("path", "status"), [("/home", 200), ("/nowhere", 404)])
def test_no_answer_is_kept_or_taken_for_something_else(ada, path, status):
    answer = ada.call("GET", path)
    assert answer.status == status
    assert answer.headers == {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
        "X-Content-Type-Options": "nosniff",
    }


def send_base64(person, body):
    event = {
        "version": "2.0",
        "rawPath": "/me",
        "headers": {},
        "requestContext": {
            "http": {"method": "PUT", "path": "/me"},
            "requestId": "1",
            "stage": "$default",
            "authorizer": {"jwt": {"claims": {"sub": person.user}}},
        },
        "body": body,
        "isBase64Encoded": True,
    }
    return person.receive(event)


def test_a_body_in_base64(ada):
    profile = {"name": "Zoë", "emoji": "🦊", "color": "sky", "currency": "EUR", "hidden": []}
    body = base64.b64encode(json.dumps(profile).encode()).decode()
    assert send_base64(ada, body).body == {**profile, "imageId": None}


@pytest.mark.parametrize("body", [base64.b64encode(b"\xff\xfe{").decode(), "a"])
def test_a_body_that_is_no_text(ada, body):
    answer = send_base64(ada, body)
    assert (answer.status, answer.code) == (400, "bad_json")


def test_a_body_that_is_too_large_is_not_even_parsed(ada, team):
    limit = 128 * 1024
    assert ada.send("PUT", "/me", "{" + " " * (limit - 1)).code == "bad_json"
    answer = ada.send("PUT", "/me", "{" + " " * limit)
    assert (answer.status, answer.code) == (413, "too_large")
    assert ada.send("PUT", "/me", "ü" * (limit // 2 + 1)).code == "too_large"
    batch = f"{team.path}/entries/batch"
    assert ada.send("POST", batch, " " * (4 * limit)).code == "bad_json"
    assert ada.send("POST", batch, " " * (4 * limit + 1)).code == "too_large"


def test_the_largest_bill_fits(world, ada):
    names = [f"Person {k}" for k in range(49)]
    team = world.group(ada, *names)
    units = dict.fromkeys(team.spots.values(), 99)
    items = [{"name": "x" * 80, "price": 100_000_000_000, "units": units} for _ in range(60)]
    split = {"mode": "items", "members": list(units), "items": items}
    entry = team.expense(100_000_000_000, split=split, note="n" * 500, title="t" * 80)
    assert 80_000 < len(json.dumps(entry)) < 128 * 1024
    team.add(entry)
    assert sum(team.balances().values()) == 0


@pytest.mark.parametrize(
    ("changes", "fields"),
    [
        ({"amount": 12.0}, {"amount": "type"}),
        ({"amount": "12"}, {"amount": "type"}),
        ({"amount": True}, {"amount": "type"}),
        ({"amount": 10**40, "baseAmount": 0}, {"amount": "range", "baseAmount": "range"}),
        ({"amount": 100_000_000_001}, {"amount": "range"}),
        ({"title": None}, {"title": "type"}),
        ({"title": "a\nb"}, {"title": "characters"}),
        ({"title": "x" * 81}, {"title": "length"}),
        ({"note": "x" * 501}, {"note": "length"}),
        ({"kind": "gift"}, {"kind": "format"}),
        ({"kind": 1}, {"kind": "type"}),
        ({"category": "fun"}, {"category": "format"}),
        ({"category": None}, {"category": "payment_shape"}),
        ({"method": "cash"}, {"method": "payment_shape"}),
        ({"method": "gold"}, {"method": "format"}),
        ({"currency": "eur"}, {"currency": "format"}),
        ({"date": "2026-02-30"}, {"date": "format"}),
        ({"date": "2027-06-17"}, {"date": "range"}),
        ({"rate": "1.0"}, {"baseAmount": "conversion_mismatch"}),
        ({"payers": {"x": "1"}}, {"payers": "type"}),
        ({"payers": {}}, {"payers": "payer_sum"}),
        ({"split": {}}, {"split": "required"}),
        ({"split": {"mode": "fair"}}, {"split": "format"}),
        ({"split": {"mode": "equal"}}, {"split.members": "required"}),
        ({"split": {"mode": "equal", "members": []}}, {"split.members": "required"}),
        ({"split": {"mode": "shares", "values": {"x": 1.5}}}, {"split.values": "type"}),
        (
            {
                "split": {
                    "mode": "items",
                    "members": [],
                    "items": [{"name": "\t\x00", "price": None, "units": {"x": 0.5}}],
                },
            },
            {"split.items.0.name": "characters", "split.items.0.price": "type", "split.items.0.units": "type"},
        ),
        ({"extra": 1}, {"extra": "unknown_field"}),
        ({"id": "x"}, {"id": "format"}),
    ],
)
def test_invalid_entries(world, team, changes, fields):
    before = world.dump()
    answer = team.owner.call("POST", f"{team.path}/entries", {**team.expense(), **changes})
    assert (answer.status, answer.code, answer.fields) == (422, "invalid", fields)
    assert world.dump() == before


def test_a_missing_field(team):
    entry = team.expense()
    del entry["amount"]
    assert team.owner.call("POST", f"{team.path}/entries", entry).fields == {"amount": "required"}


def test_not_more_than_fifty_problems_are_listed(team):
    changes = {f"extra{k}": 1 for k in range(60)}
    answer = team.owner.call("POST", f"{team.path}/entries", {**team.expense(), **changes})
    assert len(answer.fields) == 50


@pytest.mark.parametrize(
    ("path", "query", "fields"),
    [
        ("/entries", {"limit": 0}, {"limit": "range"}),
        ("/entries", {"limit": 201}, {"limit": "range"}),
        ("/entries", {"limit": "1.0"}, {"limit": "type"}),
        ("/entries", {"limit": "٣"}, {"limit": "type"}),
        ("/entries", {"limit": "1" * 16}, {"limit": "type"}),
        ("/entries", {"from": "yesterday", "to": "2026-13-01"}, {"from": "format", "to": "format"}),
        ("/entries", {"before": "2026-06-10"}, {"before": "format"}),
        ("/entries", {"page": 2}, {"page": "unknown_field"}),
        ("/activity", {"limit": 101}, {"limit": "range"}),
        ("/activity", {"limit": 0}, {"limit": "range"}),
        ("/activity", {"before": "x"}, {"before": "format"}),
        ("", {"entries": 0}, {"entries": "range"}),
        ("", {"entries": 201}, {"entries": "range"}),
        ("", {"known": "-1", "since": "x"}, {"known": "type", "since": "format"}),
    ],
)
def test_invalid_queries(team, path, query, fields):
    answer = team.owner.call("GET", team.path + path, **query)
    assert (answer.status, answer.code, answer.fields) == (422, "invalid", fields)


def test_a_version_is_needed_to_delete(team):
    assert team.owner.call("DELETE", team.path).fields == {"version": "required"}
    assert team.owner.call("DELETE", team.path, version="x").fields == {"version": "type"}


def test_large_answers_are_compressed_when_the_browser_can_read_them(team):
    def get(path, headers):
        event = {
            "version": "2.0",
            "rawPath": path,
            "headers": headers,
            "requestContext": {
                "http": {"method": "GET", "path": path},
                "requestId": "1",
                "stage": "$default",
                "authorizer": {"jwt": {"claims": {"sub": team.owner.user}}},
            },
        }
        return team.owner.receive(event)

    team.add()
    large = get(team.path, {"accept-encoding": "gzip, br"})
    assert large.headers["Content-Encoding"] == "gzip"
    assert large.headers["Cache-Control"] == "no-store"
    assert large.body == get(team.path, {}).body
    assert "Content-Encoding" not in get(team.path, {}).headers
    assert "Content-Encoding" not in get(f"{team.path}/rules", {"accept-encoding": "gzip"}).headers


def test_logs_carry_the_id_of_the_request(ada):
    ada.get("/home")
    assert logger.get_correlation_id() == "correlation-id"


def error(code):
    return ClientError({"Error": {"Code": code, "Message": code}}, "Query")


@pytest.mark.parametrize(
    ("failure", "status", "code"),
    [
        (error("ProvisionedThroughputExceededException"), 503, "busy"),
        (error("ThrottlingException"), 503, "busy"),
        (error("InternalServerError"), 503, "busy"),
        (error("ValidationException"), 500, "internal"),
        (error("AccessDeniedException"), 500, "internal"),
        (ConnectTimeoutError(endpoint_url="x"), 503, "busy"),
        (EndpointConnectionError(endpoint_url="x"), 503, "busy"),
        (ParamValidationError(report="x"), 500, "internal"),
        (KeyError("x"), 500, "internal"),
    ],
)
def test_when_the_table_fails(ada, monkeypatch, failure, status, code):
    def fail(*_: object, **__: object) -> None:
        raise failure

    monkeypatch.setattr(store, "query", fail)
    answer = ada.call("GET", "/home")
    assert (answer.status, answer.code) == (status, code)
    assert answer.headers.get("Retry-After") == ("1" if code == "busy" else None)
