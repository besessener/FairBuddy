"""Who may do what, for every route there is."""
# ruff: noqa: PLR2004

import logging
from http import HTTPStatus

import pytest
from fairbuddy_api.routes import app

ID = "01J00000000000000000000000"
ENTRY = {
    "kind": "expense",
    "title": "Dinner",
    "category": "food",
    "note": "",
    "date": "2026-06-10",
    "amount": 100,
    "currency": "EUR",
    "rate": None,
    "baseAmount": 100,
    "payers": {ID: 100},
    "split": {"mode": "equal", "members": [ID]},
    "method": None,
}
TEMPLATE = {key: ENTRY[key] for key in ("title", "note", "category", "amount", "payers", "split")}
RULE = {
    "every": "month",
    "start": "2026-06-10",
    "end": None,
    "template": TEMPLATE,
}
DEVICE = {
    "endpoint": "https://fcm.googleapis.com/fcm/send/x",
    "p256dh": "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    "auth": "BTBZMqHH6r4Tts7J_aSIgg",
    "language": "en",
}
PROFILE = {"name": "Ada", "emoji": "🦊", "color": "sky", "currency": "EUR", "hidden": []}
DETAILS = {"paypal": None, "bank": None, "other": None}
JOIN = {"new": {"id": ID, "name": "Eve"}}

# A valid body, or a query as keyword arguments, for every route of a group.
GROUP_ROUTES = {
    ("GET", ""): {},
    ("PATCH", ""): ({"version": 1, "name": "Mine"},),
    ("DELETE", ""): {"version": 1},
    ("POST", "/restore"): (),
    ("PATCH", "/me"): ({"pinned": True},),
    ("POST", "/images"): (),
    ("GET", "/images/<image_id>"): {},
    ("PUT", "/image"): ({"imageId": ID},),
    ("DELETE", "/image"): (),
    ("POST", "/members"): ({"id": ID, "name": "Eve"},),
    ("PATCH", "/members/<member_id>"): ({"name": "Eve"},),
    ("DELETE", "/members/<member_id>"): (),
    ("POST", "/members/<member_id>/claim"): (),
    ("GET", "/members/<member_id>/payment-details"): {},
    ("POST", "/invite"): ({"reset": False},),
    ("GET", "/entries"): {},
    ("POST", "/entries"): ({**ENTRY, "id": ID},),
    ("POST", "/entries/batch"): ({"entries": [{**ENTRY, "id": ID}]},),
    ("GET", "/entries/<entry_id>"): {},
    ("PUT", "/entries/<entry_id>"): ({**ENTRY, "version": 1},),
    ("DELETE", "/entries/<entry_id>"): {"version": 1},
    ("POST", "/entries/<entry_id>/restore"): (),
    ("POST", "/entries/<entry_id>/confirm"): (),
    ("PUT", "/entries/<entry_id>/image"): ({"imageId": ID},),
    ("DELETE", "/entries/<entry_id>/image"): (),
    ("GET", "/rules"): {},
    ("POST", "/rules"): ({**RULE, "id": ID},),
    ("PUT", "/rules/<rule_id>"): ({**RULE, "version": 1, "status": "active"},),
    ("DELETE", "/rules/<rule_id>"): {"version": 1},
    ("GET", "/activity"): {},
}
OTHER_ROUTES = {
    ("GET", "/home"): {},
    ("PUT", "/me"): (PROFILE,),
    ("DELETE", "/me"): (),
    ("POST", "/me/images"): (),
    ("PUT", "/me/image"): ({"imageId": ID},),
    ("DELETE", "/me/image"): (),
    ("GET", "/faces"): {"ids": ID},
    ("GET", "/me/payment-details"): {},
    ("PUT", "/me/payment-details"): (DETAILS,),
    ("PUT", "/me/push"): (DEVICE,),
    ("DELETE", "/me/push"): (),
    ("POST", "/groups"): ({**PROFILE, "id": ID, "me": {"id": ID, "name": "Eve"}, "members": []},),
    ("GET", "/invites/<code>"): {},
    ("POST", "/invites/<code>/join"): (JOIN,),
    ("GET", "/activity"): {},
}
PUBLIC_ROUTES = {
    ("GET", "/public/invites/<code>"),
    ("GET", "/public/access"),
    ("POST", "/public/access"),
    ("GET", "/public/access/<code>"),
    ("POST", "/public/access/<code>"),
}


def ask(person, method, path, sent):
    if isinstance(sent, dict):
        return person.call(method, path, **sent)
    return person.call(method, path, *sent)


def fill(path, team, entry_id, rule_id):
    ids = {"entry_id": entry_id, "rule_id": rule_id, "member_id": team.spots["Ben"], "image_id": ID}
    for name, value in ids.items():
        path = path.replace(f"<{name}>", value)
    return team.path + path


def test_the_lists_above_are_complete():
    routes = {(route.method, route.path) for route in (*app._static_routes, *app._dynamic_routes)}  # noqa: SLF001
    listed = {(method, "/groups/<group_id>" + path) for method, path in GROUP_ROUTES}
    assert {method for method, _ in routes} == {"GET", "POST", "PUT", "PATCH", "DELETE"}
    assert routes == listed | OTHER_ROUTES.keys() | PUBLIC_ROUTES


@pytest.fixture
def full(world, team):
    """Return a group in which every id of a path exists."""
    entry = team.add()
    template = {**TEMPLATE, "payers": entry["payers"], "split": entry["split"], "amount": 3000}
    rule_id = world.id("RENT")
    team.owner.post(f"{team.path}/rules", {**RULE, "start": "2027-01-01", "template": template, "id": rule_id})
    return team, entry["id"], rule_id


def test_strangers_and_former_members_find_nothing(world, full):
    team, *ids = full
    former = team.join("Mia")
    former.delete(f"{team.path}/members/{team.spots['Mia']}", status=204)
    before = world.dump()
    for person in (world.account("Eve"), former):
        for (method, path), sent in GROUP_ROUTES.items():
            answer = ask(person, method, fill(path, team, *ids), sent)
            assert (answer.status, answer.code) == (404, "not_found"), (method, path)
    assert world.dump() == before


def test_a_deleted_group_is_gone_for_everybody_but_its_owner(world, full):
    team, *ids = full
    ben = team.join("Ben")
    team.owner.delete(team.path, status=204, version=team.read()["version"])
    before = world.dump()
    for person in (ben, team.owner):
        for (method, path), sent in GROUP_ROUTES.items():
            is_for_owners = (method, path) in {("DELETE", ""), ("POST", "/restore")}
            if person is team.owner and is_for_owners:
                continue
            answer = ask(person, method, fill(path, team, *ids), sent)
            assert (answer.status, answer.code) == (404, "not_found"), (method, path)
    assert world.dump() == before


def test_nobody_gets_in_without_a_token(world, full):
    team, *ids = full
    nobody = type(team.owner)(None)
    before = world.dump()
    groups = {(method, fill(path, team, *ids)): sent for (method, path), sent in GROUP_ROUTES.items()}
    for (method, path), sent in {**groups, **OTHER_ROUTES}.items():
        answer = ask(nobody, method, path.replace("<code>", "c" * 22), sent)
        assert (answer.status, answer.code) == (401, "unauthorized"), (method, path)
    assert world.dump() == before


@pytest.mark.parametrize("bad", ["x", ID.lower(), ID + "0", "8" + ID[1:], ID[:-1] + "U", "x" * 3000, "%2E%2E", "a b"])
def test_a_malformed_id_does_not_exist(team, bad):
    for path in (f"/groups/{bad}", f"{team.path}/entries/{bad}", f"{team.path}/images/{bad}"):
        answer = team.owner.call("GET", path)
        assert (answer.status, answer.code) == (404, "not_found")


def test_an_unknown_route_does_not_exist(ada):
    for method, path in (("GET", "/"), ("GET", "/nope"), ("POST", "/home"), ("OPTIONS", "/home")):
        answer = ada.call(method, path)
        assert (answer.status, answer.code) == (404, "not_found")


def test_only_the_owner_may(world, team):
    ben = team.join("Ben")
    team.join("Mia")
    before = world.dump()
    for answer in (
        ben.call("DELETE", team.path, version=team.read()["version"]),
        ben.call("POST", f"{team.path}/restore"),
        ben.call("DELETE", f"{team.path}/members/{team.spots['Ada']}"),
        ben.call("DELETE", f"{team.path}/members/{team.spots['Mia']}"),
        ben.call("POST", f"{team.path}/invite", {"reset": True}),
    ):
        assert (answer.status, answer.code) == (403, "owner_only")
    assert world.dump() == before


def test_the_token_says_who_acts(team):
    ben = team.join("Ben")
    entry = team.add(by=ben)
    assert entry["createdBy"] == {"id": team.spots["Ben"], "name": "Ben"}
    answer = ben.call("POST", f"{team.path}/entries", {**team.expense(), "createdBy": {"id": team.spots["Ada"]}})
    assert answer.fields == {"createdBy": "unknown_field"}


def test_nobody_learns_the_account_of_another(world, team):
    ben = team.join("Ben")
    seen_by_ada = {member["name"]: member["personId"] for member in team.read()["members"]}
    seen_by_ben = {member["name"]: member["personId"] for member in team.read(ben)["members"]}
    assert seen_by_ada["Mia"] is None
    assert len(seen_by_ada["Ben"]) == 16
    assert seen_by_ada["Ben"] != seen_by_ben["Ben"]
    other = world.group(world.person("Ada"), "Ben")
    other.join("Ben", ben)
    assert other.member("Ben")["personId"] == seen_by_ada["Ben"]
    for path in ("/home", team.path, "/activity"):
        assert "sub-of" not in str(team.owner.get(path))


def test_secrets_stay_out_of_the_logs(team, caplog, monkeypatch):
    caplog.set_level(logging.DEBUG)
    ben = team.join("Ben")
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    details = {
        "paypal": {"handle": "BenExample"},
        "bank": {"name": "Ben Example", "iban": "DE89370400440532013000", "bic": None},
        "other": None,
    }
    ben.put("/me/payment-details", details)
    ben.call("PUT", "/me/payment-details", {**details, "bank": {**details["bank"], "iban": "DE89370400440532013001"}})
    team.add(team.expense(payer="Ben"))
    team.owner.get(f"{team.path}/members/{team.spots['Ben']}/payment-details")

    def fail(*_: object) -> None:
        msg = "unexpected"
        raise RuntimeError(msg)

    monkeypatch.setattr("fairbuddy_api.store.get", fail)
    answer = ben.call("GET", f"/invites/{code}")
    assert (answer.status, answer.code) == (HTTPStatus.INTERNAL_SERVER_ERROR, "internal")
    assert "unexpected" not in str(answer.body)
    ours = [record for record in caplog.records if record.name.startswith(("service", "fairbuddy"))]
    assert "/invites/" in str(ours[-1].__dict__["route"])
    logged = "".join(str(record.__dict__) for record in ours)
    for secret in ("BenExample", "DE8937", code, "token-of"):
        assert secret not in logged
