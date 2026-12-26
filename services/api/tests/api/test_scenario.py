"""The story that also runs against the trial mode and the HTTP client of the site."""
# ruff: noqa: PLR2004

import json
from pathlib import Path

import pytest

STORY = json.loads((Path(__file__).parents[4] / "tests" / "vectors" / "scenario.json").read_text())

# Method and path of every operation of ApiClient. A path takes its ids from the first arguments; then come a body or,
# for "?", a query. A name behind ":" wraps the last argument.
ROUTES = {
    "getHome": "GET /home",
    "putProfile": "PUT /me",
    "setProfileImage": "PUT /me/image : imageId",
    "deleteProfileImage": "DELETE /me/image",
    "getFaces": "GET /faces ? ids",
    "deleteAccount": "DELETE /me",
    "getMyPaymentDetails": "GET /me/payment-details",
    "putMyPaymentDetails": "PUT /me/payment-details",
    "savePush": "PUT /me/push",
    "removePushes": "DELETE /me/push",
    "createGroup": "POST /groups",
    "getGroup": "GET /groups/{} ?",
    "updateGroup": "PATCH /groups/{}",
    "deleteGroup": "DELETE /groups/{} ? version",
    "restoreGroup": "POST /groups/{}/restore",
    "updateGroupLink": "PATCH /groups/{}/me",
    "getImageUrl": "GET /groups/{}/images/{}",
    "setGroupImage": "PUT /groups/{}/image : imageId",
    "deleteGroupImage": "DELETE /groups/{}/image",
    "addMember": "POST /groups/{}/members",
    "renameMember": "PATCH /groups/{}/members/{} : name",
    "removeMember": "DELETE /groups/{}/members/{}",
    "claimMember": "POST /groups/{}/members/{}/claim",
    "getMemberPaymentDetails": "GET /groups/{}/members/{}/payment-details",
    "getInvite": "POST /groups/{}/invite : reset",
    "previewInvite": "GET /public/invites/{}",
    "openInvite": "GET /invites/{}",
    "joinInvite": "POST /invites/{}/join",
    "listEntries": "GET /groups/{}/entries ?",
    "createEntry": "POST /groups/{}/entries",
    "importEntries": "POST /groups/{}/entries/batch : entries",
    "getEntry": "GET /groups/{}/entries/{}",
    "updateEntry": "PUT /groups/{}/entries/{}",
    "deleteEntry": "DELETE /groups/{}/entries/{} ? version",
    "restoreEntry": "POST /groups/{}/entries/{}/restore",
    "confirmEntry": "POST /groups/{}/entries/{}/confirm",
    "setEntryImage": "PUT /groups/{}/entries/{}/image : imageId",
    "deleteEntryImage": "DELETE /groups/{}/entries/{}/image",
    "listRules": "GET /groups/{}/rules",
    "createRule": "POST /groups/{}/rules",
    "updateRule": "PUT /groups/{}/rules/{}",
    "deleteRule": "DELETE /groups/{}/rules/{} ? version",
    "listGroupActivity": "GET /groups/{}/activity ?",
    "listActivity": "GET /activity ?",
}


def send(person, operation, args):
    method, path, *rest = ROUTES[operation].split()
    ids, more = args[: path.count("{}")], args[path.count("{}") :]
    path = path.format(*ids)
    kind, name = (*rest, None, None)[:2]
    last = more[0] if more else None
    if operation == "getFaces":
        last = ",".join(more[0])
    if kind == "?":
        return person.call(method, path, **({name: last} if name else last or {}))
    return person.call(method, path, {name: last} if name else last)


def difference(expected, actual, path="result"):
    """Return where `expected` is not a part of `actual`."""
    if expected == "$any":
        return None
    if isinstance(expected, dict) and isinstance(actual, dict):
        found = (
            difference(value, actual[key], f"{path}.{key}") if key in actual else f"{path}.{key} is missing"
            for key, value in expected.items()
        )
        return next(filter(None, found), None)
    if isinstance(expected, list) and isinstance(actual, list) and len(expected) == len(actual):
        found = (difference(*pair, f"{path}.{k}") for k, pair in enumerate(zip(expected, actual, strict=True)))
        return next(filter(None, found), None)
    same = type(expected) is type(actual) and expected == actual
    return None if same else f"{path}: {actual!r} is not {expected!r}"


def test_the_story_has_a_known_format():
    assert STORY.keys() == {"version", "function", "today", "steps"}
    assert (STORY["version"], STORY["function"]) == (1, "scenario")
    for step in STORY["steps"]:
        assert step.keys() - {"result", "error"} == {"as", "operation", "args", "accounts"}
        assert not {"result", "error"} <= step.keys()
    assert {step["operation"] for step in STORY["steps"]} == ROUTES.keys()


@pytest.mark.usefixtures("sign_in_deleted")
def test_every_step_gives_the_same_result_here(world):
    known = {}
    for number, step in enumerate(STORY["steps"], 1):
        operation, name = step["operation"], step["as"]
        args = [known.get(arg, arg) if isinstance(arg, str) else arg for arg in step["args"]]
        args = [
            {**arg, "since": known[arg["since"]]} if isinstance(arg, dict) and "since" in arg else arg for arg in args
        ]
        if operation in {"setGroupImage", "setEntryImage"} and step.get("error") != "image_missing":
            world.upload(args[0], args[-1])
        if operation == "setProfileImage" and "error" not in step:
            world.upload_face(world.account(name), args[0])

        answer = send(world.account(name), operation, args)

        where = f"step {number}, {operation} by {name}"
        if "error" in step:
            assert answer.status >= 400, where
            assert answer.code == step["error"], where
            continue
        assert answer.status < 300, (where, answer.body)
        result = answer.body["items"] if operation == "listRules" else answer.body
        assert difference(step.get("result"), result) is None, where
        if operation == "getInvite":
            known["$code"] = result["code"]
        if operation == "getGroup" and result:
            known["$lastActivityId"] = result["group"]["lastActivityId"]


@pytest.mark.parametrize(
    ("expected", "actual", "found"),
    [
        ({"a": "$any"}, {"a": 0, "b": 1}, None),
        ({"a": "$any"}, {"b": 1}, "result.a is missing"),
        ({"a": [1]}, {"a": [1, 2]}, "result.a: [1, 2] is not [1]"),
        ({"a": [{"b": 1}]}, {"a": [{"b": 2}]}, "result.a.0.b: 2 is not 1"),
        ({"a": False}, {"a": 0}, "result.a: 0 is not False"),
    ],
)
def test_differences_are_found(expected, actual, found):
    assert difference(expected, actual) == found
