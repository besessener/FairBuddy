"""Making, changing, deleting and bringing back groups."""
# ruff: noqa: PLR2004

from itertools import batched

import pytest
from fairbuddy_api import clock, ledger, members, store


def new_group(world, **changes):
    return {
        "id": world.id("GRQP"),
        "name": "Flat",
        "emoji": "🏠",
        "color": "sky",
        "currency": "EUR",
        "me": {"id": world.id("MEMB"), "name": "Ada"},
        "members": [],
        **changes,
    }


def test_a_new_group(world, ada):
    wanted = new_group(world, members=[{"id": world.id("MEMB"), "name": "Ben"}])
    group = ada.post("/groups", wanted)
    assert {key: group[key] for key in ("id", "name", "emoji", "color", "currency")} == {
        key: wanted[key] for key in ("id", "name", "emoji", "color", "currency")
    }
    assert [(m["name"], m["account"], m["owner"]) for m in group["members"]] == [
        ("Ada", True, True),
        ("Ben", False, False),
    ]
    assert (group["version"], group["revision"], group["activityCount"], group["unread"]) == (1, 1, 1, 0)
    assert ada.get(f"/groups/{group['id']}")["group"] == group
    assert ada.get("/home")["groups"] == [group]


def test_the_same_request_twice_makes_one_group(world, ada):
    wanted = new_group(world)
    first = ada.post("/groups", wanted)
    before = world.dump()
    assert ada.post("/groups", wanted, 200) == first
    assert world.dump() == before


def test_the_id_of_somebody_else(world, team):
    ben = world.person("Ben")
    before = world.dump()
    answer = ben.call("POST", "/groups", new_group(world, id=team.id))
    assert (answer.status, answer.code) == (409, "id_taken")
    team.owner.delete(team.path, 204, version=1)
    assert team.owner.call("POST", "/groups", new_group(world, id=team.id)).code == "id_taken"
    assert len(world.dump()) == len(before) + 1


def test_a_group_needs_a_profile(world):
    answer = world.account("Eve").call("POST", "/groups", new_group(world))
    assert (answer.status, answer.code) == (409, "profile_required")
    assert world.dump() == []


def test_ids_of_members_must_differ(world, ada):
    member = {"id": world.id("MEMB"), "name": "Ben"}
    for wanted in (new_group(world, members=[member, member]), new_group(world, members=[member], me=member)):
        assert ada.call("POST", "/groups", wanted).fields == {"members": "format"}


def test_at_most_fifty_people(world, ada):
    others = [{"id": world.id("MEMB"), "name": f"Person {k}"} for k in range(50)]
    assert ada.call("POST", "/groups", new_group(world, members=others)).fields == {"members": "length"}
    group = ada.post("/groups", new_group(world, members=others[:49]))
    answer = ada.call("POST", f"/groups/{group['id']}/members", others[49])
    assert (answer.status, answer.code) == (409, "limit_reached")
    assert answer.body["error"]["fields"] == [{"path": "", "code": "members"}]


def fill(world, person, count, **changes):
    """Put somebody into many groups and return the links."""
    links = [members.new_link(person.user, world.id("GRQP"), world.id("MEMB"), 1) for _ in range(count)]
    for part in batched(links, 50, strict=False):
        headers = [
            store.new_item(store.header_key(store.id_of(link)), data={"members": {}}, **changes) for link in part
        ]
        store.transact([store.add_item(item) for item in (*part, *headers)])
    return links


def test_at_most_a_hundred_groups(world, ada):
    links = fill(world, ada, 99)
    ada.post("/groups", new_group(world))
    answer = ada.call("POST", "/groups", new_group(world))
    assert (answer.status, answer.code) == (409, "limit_reached")
    assert answer.body["error"]["fields"] == [{"path": "", "code": "groups"}]
    team = world.group(world.person("Ben"), "Mia")
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    answer = ada.call("POST", f"/invites/{code}/join", {"claim": team.spots["Mia"]})
    assert answer.body["error"]["fields"] == [{"path": "", "code": "groups"}]
    store.transact([store.update_item(store.header_key(store.id_of(links[0])), {"deletedAt": clock.now()})])
    ada.post(f"/invites/{code}/join", {"claim": team.spots["Mia"]}, 200)


def test_deleted_groups_leave_room_but_not_endlessly(world, team):
    ben = team.join("Ben")
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}

    def add_ben():
        member = {"id": world.id("MEMB"), "name": "Ben", "known": known}
        answer = team.owner.call("POST", "/groups", new_group(world, members=[member]))
        return answer.body["error"]["fields"] if answer.status == 409 else answer.status

    fill(world, ben, 98, deletedAt=clock.now())
    assert add_ben() == 201
    assert add_ben() == [{"path": "known", "code": "groups"}]
    fill(world, ben, 199, deletedAt=clock.now())
    ben.post("/groups", new_group(world))
    assert ben.call("POST", "/groups", new_group(world)).code == "limit_reached"


def test_a_group_with_many_people_i_know(world, ada, monkeypatch):
    """A transaction has at most 100 actions."""
    crowd = [world.person(f"P{k}") for k in range(49)]
    spots = {f"{person.user}": world.id("MEMB") for person in crowd}
    big = world.group(ada)
    settings = world.stored(store.header_key(big.id))["data"]
    for user, spot in spots.items():
        settings["members"][spot] = {**members.open_spot(spot, "X"), "user": user}
    store.transact([store.update_item(store.header_key(big.id), {"data": settings})])
    known = [
        {"id": world.id("MEMB"), "name": "X", "known": {"groupId": big.id, "memberId": spot}} for spot in spots.values()
    ]
    write, sizes = store.transact, []
    monkeypatch.setattr(store, "transact", lambda actions: sizes.append(len(actions)) or write(actions))
    answer = ada.call("POST", "/groups", new_group(world, members=known))
    assert (answer.status, answer.code) == (409, "limit_reached")
    assert answer.body["error"]["fields"] == [{"path": "", "code": "members"}]
    group = ada.post("/groups", new_group(world, members=known[:48]))
    assert sum(member["account"] for member in group["members"]) == 49
    assert sizes == [100]


@pytest.mark.parametrize(
    ("change", "path", "code"),
    [
        ({"name": " "}, "name", "required"),
        ({"name": "x" * 61}, "name", "length"),
        ({"name": "a\u202eb"}, "name", "characters"),
        ({"emoji": ""}, "emoji", "required"),
        ({"emoji": "x" * 17}, "emoji", "length"),
        ({"emoji": "🏴" * 16 + "🏴"}, "emoji", "length"),
        ({"color": "red"}, "color", "format"),
        ({"currency": "XXX"}, "currency", "format"),
        ({"me": None}, "me", "type"),
        ({"members": [{"id": "x", "name": ""}]}, "members.0.id", "format"),
    ],
)
def test_invalid_groups(world, ada, change, path, code):
    answer = ada.call("POST", "/groups", new_group(world, **change))
    assert (answer.status, answer.code) == (422, "invalid")
    assert answer.fields[path] == code


def test_text_is_normalised(world, ada):
    group = ada.post("/groups", new_group(world, name="  Cafe\u0301 "))
    assert group["name"] == "Café"


def test_change_the_settings(team):
    before = team.read()
    wanted = {"name": "Porto", "emoji": "⛵", "color": "mint", "currency": "CHF"}
    after = team.owner.patch(team.path, {"version": before["version"], **wanted})
    changed = {"version": before["version"] + 1, "revision": before["revision"] + 1, "activityCount": 2}
    record = team.owner.get(f"{team.path}/activity")["items"][0]
    assert after == {**before, **wanted, **changed, "lastActivityId": record["id"]}
    assert record["type"] == "group.updated"
    assert record["changes"] == [
        {"field": key, "from": before[key], "to": wanted[key]} for key in ("name", "emoji", "color", "currency")
    ]


def test_a_change_of_nothing_writes_nothing(world, team):
    before = world.dump()
    team.owner.patch(team.path, {"version": 77, "name": "Lisbon"})
    team.owner.patch(team.path, {"version": 77})
    assert world.dump() == before


def test_an_old_version_cannot_overwrite(team):
    team.owner.patch(team.path, {"version": 1, "name": "Porto"})
    answer = team.owner.call("PATCH", team.path, {"version": 1, "name": "Madrid"})
    assert (answer.status, answer.code) == (409, "version_conflict")
    assert answer.body["error"]["current"] == team.read()
    assert team.read()["name"] == "Porto"


def test_null_is_not_a_setting(team):
    assert team.owner.call("PATCH", team.path, {"version": 1, "name": None}).fields == {"name": "type"}


def test_the_currency_is_locked_by_entries_and_rules(team):
    def change(version, currency="CHF"):
        return team.owner.call("PATCH", team.path, {"version": version, "currency": currency})

    entry = team.add()
    assert (change(1).status, change(1).code) == (409, "currency_locked")
    team.owner.delete(f"{team.path}/entries/{entry['id']}", version=1)
    assert change(1).body["currency"] == "CHF"
    answer = team.owner.call("POST", f"{team.path}/entries/{entry['id']}/restore")
    assert (answer.status, answer.code) == (409, "currency_locked")
    team.owner.post(f"{team.path}/rules", team.rule())
    assert change(3, "EUR").code == "currency_locked"


def test_an_entry_from_before_the_currency_changed_is_refused(world, team):
    team.owner.patch(team.path, {"version": 1, "currency": "CHF"})
    late = {**team.expense(), "baseCurrency": "EUR"}
    before = world.dump()
    for path, body in (("entries", late), ("entries/batch", {"entries": [late]})):
        answer = team.owner.call("POST", f"{team.path}/{path}", body)
        assert (answer.status, answer.code) == (409, "currency_locked")
    assert world.dump() == before
    known = {**late, "currency": "CHF", "baseCurrency": "CHF"}
    assert team.owner.post(f"{team.path}/entries", known)["entry"]["baseCurrency"] == "CHF"


def test_the_default_split(world, team):
    ada, ben, mia = team.spots.values()
    split = {"mode": "percent", "values": {ada: 5000, ben: 5000}}
    group = team.owner.patch(team.path, {"version": 1, "defaultSplit": split})
    assert group["defaultSplit"] == split
    assert team.owner.get(f"{team.path}/activity")["items"][0]["changes"] == [
        {"field": "defaultSplit", "from": None, "to": None},
    ]
    shares = {"mode": "shares", "values": {ada: 2, ben: 1, mia: 0}}
    assert team.owner.patch(team.path, {"version": 2, "defaultSplit": shares})["defaultSplit"] == shares
    for bad in ({"mode": "shares", "values": {world.id(): 1}}, {"mode": "percent", "values": {ada: 9999}}):
        assert team.owner.call("PATCH", team.path, {"version": 3, "defaultSplit": bad}).status == 422


def test_known_saves_the_answer(team):
    revision = team.read()["revision"]
    assert team.owner.call("GET", team.path, known=revision).status == 204
    assert team.owner.get(team.path, known=revision - 1)["group"]["revision"] == revision
    team.add()
    assert team.owner.get(team.path, known=revision)["group"]["entryCount"] == 1


def test_delete_and_restore(world, team):
    ben = team.join("Ben")
    team.add()
    before = team.read()
    team.owner.delete(team.path, 204, version=before["version"])
    assert ben.get("/home") == {"profile": ben.get("/home")["profile"], "groups": [], "deletedGroups": []}
    home = team.owner.get("/home")
    assert home["groups"] == []
    gone = {key: before[key] for key in ("id", "name", "emoji", "color")}
    assert home["deletedGroups"] == [{**gone, "purgeAt": "2026-07-15"}]

    team.owner.delete(team.path, 204, version=1)
    world.pass_days(30)
    after = team.owner.post(f"{team.path}/restore", status=200)
    assert after["members"] == before["members"]
    assert after["entryCount"] == 1
    assert team.owner.post(f"{team.path}/restore", status=200) == after
    assert ben.get("/home")["groups"][0]["id"] == team.id
    assert team.activity()[-2:] == ["group.deleted", "group.restored"]


def test_after_thirty_days_a_group_is_gone(world, team):
    team.owner.delete(team.path, 204, version=1)
    world.pass_days(31)
    assert team.owner.get("/home")["deletedGroups"] == []
    assert team.owner.call("POST", f"{team.path}/restore").code == "not_found"


def test_deleting_needs_the_newest_version(team):
    team.owner.patch(team.path, {"version": 1, "name": "Porto"})
    answer = team.owner.call("DELETE", team.path, version=1)
    assert (answer.status, answer.code) == (409, "version_conflict")
    assert answer.body["error"]["current"]["version"] == 2


def test_what_i_keep_about_a_group_is_mine(world, team):
    ben = team.join("Ben")
    team.add()
    team.owner.patch(f"{team.path}/me", {"pinned": True, "archived": True}, 204)
    mine, theirs = team.read(), team.read(ben)
    assert (mine["pinned"], mine["archived"]) == (True, True)
    assert (theirs["pinned"], theirs["archived"]) == (False, False)
    team.owner.patch(f"{team.path}/me", {"pinned": False}, 204)
    assert (team.read()["pinned"], team.read()["archived"]) == (False, True)
    before = world.dump()
    team.owner.patch(f"{team.path}/me", {}, 204)
    team.owner.patch(f"{team.path}/me", {"pinned": False}, 204)
    assert world.dump() == before


def test_muting_is_mine_and_older_links_do_without(world, team):
    ben = team.join("Ben")
    before = world.dump()
    assert (team.read()["muted"], ben.get("/home")["groups"][0]["muted"]) == (False, False)
    team.owner.patch(f"{team.path}/me", {"muted": False}, 204)
    assert world.dump() == before
    team.owner.patch(f"{team.path}/me", {"muted": True}, 204)
    assert (team.read()["muted"], team.read(ben)["muted"]) == (True, False)
    team.owner.patch(f"{team.path}/me", {"pinned": True}, 204)
    assert team.read()["muted"] is True
    assert team.owner.call("PATCH", f"{team.path}/me", {"muted": 1}).fields == {"muted": "type"}


def test_seen_only_grows_and_never_beyond_what_happened(team):
    ben = team.join("Ben")
    assert team.read(ben)["unread"] == 0
    for _ in range(3):
        team.add()
    count = team.read(ben)["activityCount"]
    assert team.read(ben)["unread"] == 3
    ben.patch(f"{team.path}/me", {"seen": count - 1}, 204)
    assert team.read(ben)["unread"] == 1
    ben.patch(f"{team.path}/me", {"seen": 0}, 204)
    assert team.read(ben)["unread"] == 1
    ben.patch(f"{team.path}/me", {"seen": 1000}, 204)
    assert team.read(ben)["unread"] == 0
    team.add()
    assert team.read(ben)["unread"] == 1
    assert team.read()["unread"] == 1  # Ben joined; what Ada did herself is not new to her.


def test_changes_since_a_visit(world, team):
    kept, changed, deleted = team.add(), team.add(), team.add()
    world.pass_days(1)
    seen = team.add()
    since = team.read()["lastActivityId"]
    world.pass_days(1)
    team.owner.put(
        f"{team.path}/entries/{changed['id']}",
        {**{k: v for k, v in team.expense(500).items() if k != "id"}, "version": 1},
    )
    team.owner.delete(f"{team.path}/entries/{deleted['id']}", version=1)
    new = team.add()
    changes = team.owner.get(team.path, since=since)["changes"]
    assert {entry["id"] for entry in changes["entries"]} == {seen["id"], changed["id"], new["id"]}
    assert changes["removed"] == [deleted["id"]]
    assert kept["id"] not in str(changes)
    assert team.owner.get(team.path, since=world.id())["changes"] is None


def test_too_many_changes_and_imports_ask_for_a_new_start(world, team):
    since = team.read()["lastActivityId"]
    world.pass_days(1)
    last = world.stored(store.header_key(team.id))["lastAct"]
    records = []
    for _ in range(98):
        records.append(ledger.record(team.id, last, "group.updated", None))
        last = store.id_of(records[-1])
    store.transact([*map(store.add_item, records), store.update_item(store.header_key(team.id), {"lastAct": last})])
    assert team.owner.get(team.path, since=since)["changes"] == {"entries": [], "removed": []}
    team.owner.patch(team.path, {"version": 1, "name": "Porto"})
    assert team.owner.get(team.path, since=since)["changes"] is not None
    team.owner.patch(team.path, {"version": 2, "name": "Lisbon"})
    after = team.read()["lastActivityId"]
    assert team.owner.get(team.path, since=since)["changes"] is None
    assert team.owner.get(team.path, since=after)["changes"] is not None
    world.pass_days(1)
    entry = team.expense()
    team.owner.post(f"{team.path}/entries/batch", {"entries": [entry]}, 200)
    assert team.owner.get(team.path, since=after)["changes"] is None
    imported = team.read()["lastActivityId"]
    assert [e["id"] for e in team.owner.get(team.path, since=imported)["changes"]["entries"]] == [entry["id"]]
