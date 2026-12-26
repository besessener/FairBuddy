"""Lists of what happened."""
# ruff: noqa: PLR2004

from fairbuddy_api import ledger, store
from fairbuddy_api.domain.ids import is_id, new_id


def read(person, path, **query):
    """Read all pages and return the ids."""
    found = []
    while True:
        page = person.get(path, **query)
        assert len(page["items"]) <= query["limit"]
        found += [item["id"] for item in page["items"]]
        if page["next"] is None:
            return found
        assert page["next"] == found[-1]
        query["before"] = page["next"]


def test_pages_of_one_group(world, team):
    for _ in range(4):
        team.add()
        world.ms += 1
    ids = [item["id"] for item in team.owner.get(f"{team.path}/activity")["items"]]
    assert len(ids) == 5
    assert ids == sorted(ids, reverse=True)
    for limit in (1, 2, 4, 5, 6):
        assert read(team.owner, f"{team.path}/activity", limit=limit) == ids


def test_records_sort_even_within_a_millisecond(team):
    for _ in range(5):
        team.add()
    records = team.owner.get(f"{team.path}/activity")["items"]
    assert [record["type"] for record in records] == ["entry.created"] * 5 + ["group.created"]


def test_the_id_of_a_group_does_not_date_what_happens_in_it(world, ada):
    """It comes from the client. One from the end of time would keep a group above everything else."""
    world.group(ada, id="7" + "Z" * 25)
    last = ada.get("/home")["groups"][0]["lastActivityId"]
    assert is_id(last)
    assert last[:10] == new_id(world.ms)[:10]
    assert ada.get(f"/groups/{'7' + 'Z' * 25}", since=last)["changes"] == {"entries": [], "removed": []}


def test_pages_of_all_groups(world, team):
    teams = [team, world.group(team.owner, "Ben"), world.group(team.owner, "Mia")]
    for one in (0, 1, 1, 0, 2, 1, 0, 0):
        world.ms += 1
        teams[one].add()
    every = [item["id"] for one in teams for item in team.owner.get(f"{one.path}/activity")["items"]]
    for limit in (2, 5, 11):
        assert read(team.owner, "/activity", limit=limit) == sorted(every, reverse=True)
    items = team.owner.get("/activity", limit=2)["items"]
    assert [item["groupId"] for item in items] == [teams[0].id] * 2


def test_only_my_groups_that_are_there(world, team):
    ben = team.join("Ben")
    other = world.group(team.owner)
    assert {item["groupId"] for item in ben.get("/activity")["items"]} == {team.id}
    team.owner.delete(team.path, 204, version=team.read()["version"])
    assert ben.get("/activity") == {"items": [], "next": None}
    assert {item["groupId"] for item in team.owner.get("/activity")["items"]} == {other.id}


def test_a_record_has_every_field(team):
    entry = team.add()
    record = team.owner.get("/activity")["items"][0]
    assert record == {
        "id": team.read()["lastActivityId"],
        "groupId": team.id,
        "at": "2026-06-15T12:00:00Z",
        "type": "entry.created",
        "actor": {"id": team.spots["Ada"], "name": "Ada"},
        "entry": {
            **{key: entry[key] for key in ("id", "kind", "title", "category", "amount", "currency")},
            "payer": None,
            "payee": None,
        },
        "member": None,
        "rule": None,
        "changes": [],
        "count": None,
    }


def test_a_record_of_a_payment_names_both_sides(team):
    ben = team.join("Ben")
    payment = team.add(team.payment("Ben", "Ada", 500), by=ben)
    sides = {name: {"id": team.spots[name], "name": name} for name in ("Ada", "Ben", "Mia")}
    assert team.last_record()["entry"] == {
        **{key: payment[key] for key in ("id", "kind", "title", "category", "amount", "currency")},
        "payer": sides["Ben"],
        "payee": sides["Ada"],
    }
    path = f"{team.path}/entries/{payment['id']}"
    changed = team.payment("Ada", "Mia", 500)
    del changed["id"]
    team.owner.put(path, {**changed, "version": 1})
    team.owner.delete(path, version=2)
    team.owner.post(f"{path}/restore", status=200)
    history = team.owner.get(path)["history"]
    assert [record["type"] for record in history] == [
        f"entry.{what}" for what in ("restored", "deleted", "updated", "created")
    ]
    for record in history[:3]:
        assert (record["entry"]["payer"], record["entry"]["payee"]) == (sides["Ada"], sides["Mia"])


def test_records_from_before_payments_named_both_sides(team):
    old = {"id": "x", "kind": "payment", "title": "", "category": None, "amount": 5, "currency": "EUR"}
    after = team.read()["lastActivityId"]
    store.transact([store.add_item(ledger.record(team.id, after, "entry.created", None, entry=old))])
    assert team.last_record()["entry"] == {**old, "payer": None, "payee": None}
