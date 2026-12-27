"""Expenses, money back, payments, and what they do to the balances."""
# ruff: noqa: PLR2004

import pytest
from fairbuddy_api import ledger, store


def body(entry, version=1, **changes):
    return {**{key: value for key, value in entry.items() if key != "id"}, **changes, "version": version}


def test_who_paid_and_who_owes(world, team):
    world.pass_days(0.5)
    result = team.owner.post(f"{team.path}/entries", team.expense(1000))
    entry = result["entry"]
    assert sum(entry["shares"].values()) == 1000
    assert sorted(entry["shares"].values()) == [333, 333, 334]
    assert entry["paid"] == {team.spots["Ada"]: 1000}
    assert entry["createdAt"] == entry["updatedAt"] == "2026-06-16T00:00:00Z"
    assert result["balances"] == {
        "revision": 2,
        "members": {i: (1000 if i == team.spots["Ada"] else 0) - share for i, share in entry["shares"].items()},
    }
    team.check_counters()


def test_the_transfers_settle_everything(team):
    team.add(team.expense(3000))
    team.add(team.expense(6000, "Ben"))
    ada, ben, mia = team.spots.values()
    assert team.balances() == {"Ada": 0, "Ben": 3000, "Mia": -3000}
    assert team.owner.get(team.path)["transfers"] == [{"from": mia, "to": ben, "amount": 3000}]
    team.add(team.payment("Mia", "Ben", 3000))
    assert team.owner.get(team.path)["transfers"] == []
    assert ada not in str(team.owner.get(team.path)["transfers"])


def test_the_same_request_twice_adds_once(world, team):
    wanted = team.expense()
    first = team.owner.post(f"{team.path}/entries", wanted)
    before = world.dump()
    assert team.owner.post(f"{team.path}/entries", wanted, 200) == first
    assert team.owner.post(f"{team.path}/entries", {**wanted, "amount": 1, "baseAmount": 1, "payers": {}}, 200) == first
    assert world.dump() == before


def test_the_same_id_in_two_groups(world, team):
    other = world.group(team.owner, "Ben")
    entry = team.add()
    theirs = {**other.expense(500), "id": entry["id"]}
    assert other.add(theirs)["amount"] == 500
    other.owner.put(f"{other.path}/entries/{entry['id']}", body(theirs, title="Other"))
    assert team.owner.get(f"{team.path}/entries/{entry['id']}")["entry"]["title"] == "Dinner"
    assert len(team.owner.get(f"{team.path}/entries/{entry['id']}")["history"]) == 1


def test_people_of_another_group_cannot_be_named(world, team):
    other = world.group(team.owner, "Eve")
    entry = team.expense(split={"mode": "equal", "members": [other.spots["Eve"]]})
    answer = team.owner.call("POST", f"{team.path}/entries", entry)
    assert answer.fields == {"split.members": "unknown_member"}
    assert team.read()["entryCount"] == 0


def test_change_an_entry(team):
    ben = team.join("Ben")
    entry = team.expense(3000)
    team.add(entry)
    result = ben.put(
        f"{team.path}/entries/{entry['id']}",
        body(entry, amount=600, baseAmount=600, payers={team.spots["Ben"]: 600}),
    )
    after = result["entry"]
    assert (after["version"], after["amount"], after["createdBy"]["name"]) == (2, 600, "Ada")
    assert after["updatedBy"] == {"id": team.spots["Ben"], "name": "Ben"}
    assert team.balances() == {"Ada": -200, "Ben": 400, "Mia": -200}
    assert result["balances"]["members"] == {team.spots[name]: value for name, value in team.balances().items()}
    history = ben.get(f"{team.path}/entries/{entry['id']}")["history"]
    assert [record["type"] for record in history] == ["entry.updated", "entry.created"]
    assert history[0]["changes"] == [
        {"field": "amount", "from": 3000, "to": 600},
        {"field": "payers", "from": None, "to": None},
    ]
    assert history[0]["before"] == {key: value for key, value in entry.items() if key != "id"}
    assert history[1]["before"] is None
    team.check_counters()


def test_who_paid_changes_with_the_people_or_their_parts(team):
    entry = team.expense(3000)
    team.add(entry)
    ada, ben = team.spots["Ada"], team.spots["Ben"]
    edits = [(600, {ada: 600}), (600, {ada: 500, ben: 100}), (600, {ada: 100, ben: 500})]
    seen = []
    for version, (amount, payers) in enumerate(edits, 1):
        update = body(entry, amount=amount, baseAmount=amount, payers=payers, version=version)
        team.owner.put(f"{team.path}/entries/{entry['id']}", update)
        history = team.owner.get(f"{team.path}/entries/{entry['id']}")["history"]
        seen.append([change["field"] for change in history[0]["changes"]])
    assert seen == [["amount"], ["payers"], ["payers"]]


def test_a_change_of_nothing(world, team):
    entry = team.expense()
    stored = team.add(entry)
    before = world.dump()
    assert team.owner.put(f"{team.path}/entries/{entry['id']}", body(entry, version=9))["entry"] == stored
    assert world.dump() == before


def test_an_old_version_cannot_overwrite(world, team):
    entry = team.expense()
    team.add(entry)
    path = f"{team.path}/entries/{entry['id']}"
    team.owner.put(path, body(entry, title="Lunch"))
    before = world.dump()
    for answer in (
        team.owner.call("PUT", path, body(entry, title="Supper")),
        team.owner.call("DELETE", path, version=1),
    ):
        assert (answer.status, answer.code) == (409, "version_conflict")
        assert answer.body["error"]["current"] == team.owner.get(path)["entry"]
        assert answer.body["error"]["current"]["title"] == "Lunch"
    assert world.dump() == before


def test_delete_and_restore(world, team):
    kept, entry = team.add(), team.add(team.expense(900))
    path = f"{team.path}/entries/{entry['id']}"
    balances = team.balances()
    gone = team.owner.delete(path, version=1)
    assert (gone["entry"]["version"], gone["entry"]["deletedAt"]) == (2, "2026-06-15T12:00:00Z")
    assert team.balances() == {"Ada": 2000, "Ben": -1000, "Mia": -1000}
    assert (team.read()["entryCount"], team.member("Mia")["used"]) == (1, True)
    assert [item["id"] for item in team.owner.get(f"{team.path}/entries")["items"]] == [kept["id"]]
    before = world.dump()
    assert team.owner.delete(path, version=1) == gone
    assert world.dump() == before
    answer = team.owner.call("PUT", path, body(team.expense(), version=2))
    assert (answer.status, answer.code) == (409, "entry_deleted")
    assert answer.body["error"]["current"] == gone["entry"]
    assert team.owner.call("PUT", f"{path}/image", {"imageId": entry["id"]}).code == "entry_deleted"
    team.check_counters()

    world.pass_days(1)
    back = team.owner.post(f"{path}/restore", status=200)
    assert (back["entry"]["version"], back["entry"]["deletedAt"]) == (3, None)
    assert back["entry"]["updatedAt"] == "2026-06-16T12:00:00Z"
    assert team.balances() == balances
    assert team.read()["entryCount"] == 2
    before = world.dump()
    assert team.owner.post(f"{path}/restore", status=200) == back
    assert world.dump() == before
    history = team.owner.get(path)["history"]
    assert [record["type"] for record in history] == ["entry.restored", "entry.deleted", "entry.created"]
    assert history[1]["before"]["amount"] == 900
    team.check_counters()


def test_an_entry_that_does_not_exist(world, team):
    path = f"{team.path}/entries/{world.id('ENTR')}"
    for answer in (
        team.owner.call("GET", path),
        team.owner.call("PUT", path, body(team.expense())),
        team.owner.call("DELETE", path, version=1),
        team.owner.call("POST", f"{path}/restore"),
        team.owner.call("POST", f"{path}/confirm"),
        team.owner.call("DELETE", f"{path}/image"),
    ):
        assert (answer.status, answer.code) == (404, "not_found")


def test_who_confirms_a_payment(world, team):
    ben = team.join("Ben")
    mia = team.join("Mia")
    entry = team.add(team.payment("Ada", "Ben", 500))
    path = f"{team.path}/entries/{entry['id']}/confirm"
    assert entry["confirmed"] is False
    assert team.balances()["Ben"] == -500
    for other in (team.owner, mia):
        answer = other.call("POST", path)
        assert (answer.status, answer.code) == (403, "not_yours")
    after = ben.post(path, status=200)["entry"]
    assert (after["confirmed"], after["version"], after["updatedBy"]) == (True, 1, None)
    before = world.dump()
    ben.post(path, status=200)
    assert world.dump() == before
    assert team.activity()[-1] == "entry.confirmed"
    changed = body(team.payment("Ada", "Ben", 600))
    assert team.owner.put(f"{team.path}/entries/{entry['id']}", changed)["entry"]["confirmed"] is False
    assert team.balances()["Ben"] == -600


def test_what_i_have_to_confirm(team):
    ben, mia = team.join("Ben"), team.join("Mia")
    first, second, third = (team.payment("Ben", "Ada", amount) for amount in (100, 200, 300))
    team.add(first, by=ben)
    team.add(second, by=ben)
    team.add(team.payment("Ben", "Ada", 50))  # Ada says so herself.
    team.owner.post(f"{team.path}/entries/batch", {"entries": [team.payment("Ben", "Mia", 5)]}, 200)
    assert [team.waiting(person) for person in (team.owner, ben, mia)] == [(2, 2), (0, 0), (1, 1)]
    path = f"{team.path}/entries"
    ben.post(f"{path}/batch", {"entries": [third, first]}, 200)
    assert team.waiting(team.owner) == (3, 3)
    ben.delete(f"{path}/{third['id']}", version=1)
    ben.delete(f"{path}/{third['id']}", version=1)
    assert team.last_record()["changes"] == []
    assert team.waiting(team.owner) == (2, 2)
    ben.post(f"{path}/{third['id']}/restore", status=200)
    assert team.waiting(team.owner) == (3, 3)
    for _ in range(2):
        team.owner.post(f"{path}/{first['id']}/confirm", status=200)
        assert team.waiting(team.owner) == (2, 2)
    for payer, to, by, waiting in (
        ("Ben", "Ada", ben, (3, 1)),
        ("Ben", "Mia", ben, (2, 2)),
        ("Ben", "Mia", mia, (2, 1)),
        ("Ada", "Mia", team.owner, (2, 2)),
    ):
        version = team.owner.get(f"{path}/{first['id']}")["entry"]["version"]
        changed = body(team.payment(payer, to, 100 + version), version=version)
        by.put(f"{path}/{first['id']}", changed)
        assert (team.waiting(team.owner)[0], team.waiting(mia)[0]) == waiting
    team.check_counters()


def test_a_payment_that_did_not_arrive(team):
    ben = team.join("Ben")
    path = f"{team.path}/entries"
    not_received = [{"field": "confirmed", "from": False, "to": None}]
    first, second = (team.add(team.payment("Ben", "Ada", amount), by=ben) for amount in (100, 200))
    team.owner.delete(f"{path}/{first['id']}", version=1)
    assert team.last_record()["changes"] == not_received
    assert team.waiting(team.owner) == (1, 1)
    team.owner.post(f"{path}/{second['id']}/confirm", status=200)
    team.owner.delete(f"{path}/{second['id']}", version=1)
    assert team.last_record()["changes"] == []
    assert ben.get(f"{path}/{first['id']}")["history"][0]["changes"] == not_received
    team.check_counters()


def test_a_payment_waits_for_whoever_takes_the_spot(world, team):
    ben = team.join("Ben")
    team.add(team.payment("Ada", "Ben", 500))
    assert team.waiting(ben) == (1, 1)
    ben.delete(f"{team.path}/members/{team.spots['Ben']}", 204)
    assert team.waiting(team.owner) == (0, 0)
    assert team.waiting(team.join("Ben", world.person("Eve"))) == (1, 1)
    team.check_counters()


def test_payments_that_need_no_confirmation(team):
    ben = team.join("Ben")
    assert team.add(team.payment("Ada", "Ben", 500), by=ben)["confirmed"] is True
    assert team.add(team.payment("Ada", "Mia", 500))["confirmed"] is True
    expense = team.add()
    assert expense["confirmed"] is None
    assert ben.call("POST", f"{team.path}/entries/{expense['id']}/confirm").code == "not_yours"


def test_import(world, team):
    known = team.expense(300)
    team.add(known)
    wanted = [known, team.expense(600), team.expense(900, "Ben"), known]
    result = team.owner.post(f"{team.path}/entries/batch", {"entries": wanted}, 200)
    assert (result["created"], result["skipped"]) == (2, 2)
    assert result["balances"] == {"revision": 3, "members": {team.spots[n]: b for n, b in team.balances().items()}}
    assert team.balances() == {"Ada": 300, "Ben": 300, "Mia": -600}
    record = team.owner.get(f"{team.path}/activity")["items"][0]
    assert (record["type"], record["count"], record["entry"]) == ("entries.imported", 2, None)
    assert "ids" not in record
    before = world.dump()
    assert team.owner.post(f"{team.path}/entries/batch", {"entries": wanted}, 200)["skipped"] == 4
    assert world.dump() == before
    team.check_counters()


def test_an_import_is_all_or_nothing(world, team):
    before = world.dump()
    entries = [team.expense(), team.expense(title=None), team.expense(title="x" * 81)]
    answer = team.owner.call("POST", f"{team.path}/entries/batch", {"entries": entries})
    assert answer.fields == {"entries.1.title": "type", "entries.2.title": "length"}
    entries[1:] = [team.expense(payers={team.spots["Ada"]: 1})]
    answer = team.owner.call("POST", f"{team.path}/entries/batch", {"entries": entries})
    assert answer.fields == {"entries.1.payers": "payer_sum"}
    answer = team.owner.call("POST", f"{team.path}/entries/batch", {"entries": [team.expense()] * 51})
    assert answer.fields == {"entries": "length"}
    assert world.dump() == before


def test_a_list_that_is_too_long_is_one_problem(team):
    """Not one for every line in it: those of a whole import would need most of the memory."""
    spots = list(team.spots.values())
    splits = [
        {"mode": "items", "members": spots, "items": [{}] * 61},
        {"mode": "items", "members": [None] * 101, "items": []},
        {"mode": "equal", "members": [None] * 101},
    ]
    entries = [team.expense(split=split) for split in splits]
    answer = team.owner.call("POST", f"{team.path}/entries/batch", {"entries": entries})
    assert answer.fields == {
        "entries.0.split.items": "length",
        "entries.1.split.members": "length",
        "entries.2.split.members": "length",
    }


def test_fifty_entries_at_once(team):
    entries = [team.expense(3 * k) for k in range(1, 51)]
    result = team.owner.post(f"{team.path}/entries/batch", {"entries": entries}, 200)
    assert result["created"] == 50
    assert team.balances()["Ben"] == -sum(range(1, 51))


def test_pages_by_date(team):
    dates = ["2026-06-03", "2026-06-01", "2026-06-02", "2026-06-02", "2026-06-02", "2026-05-31"]
    ids = [team.add(team.expense(date=day))["id"] for day in dates]
    right = [ids[0], ids[4], ids[3], ids[2], ids[1], ids[5]]

    def read(**query):
        found = []
        while True:
            page = team.owner.get(f"{team.path}/entries", limit=2, **query)
            assert len(page["items"]) <= 2
            found += [item["id"] for item in page["items"]]
            if page["next"] is None:
                return found
            query["before"] = page["next"]

    assert read() == right
    assert read(**{"from": "2026-06-02"}) == right[:4]
    assert read(to="2026-06-02") == right[1:]
    assert read(**{"from": "2026-06-01", "to": "2026-06-02"}) == right[1:5]
    assert read(**{"from": "2026-06-04"}) == []
    assert read(**{"from": "2026-06-04", "to": "2026-06-01"}) == []
    assert read(before=f"2026-06-01_{ids[1]}", **{"from": "2026-06-01"}) == []
    page = team.owner.get(team.path, entries=4)["page"]
    assert [item["id"] for item in page["items"]] == right[:4]
    assert page["next"] == f"2026-06-02_{ids[2]}"
    assert team.owner.get(team.path, entries=6)["page"]["next"] is None


def test_a_date_moves_an_entry(team):
    first, second = team.add(team.expense(date="2026-06-01")), team.expense(date="2026-06-02")
    team.add(second)
    team.owner.put(f"{team.path}/entries/{second['id']}", body(second, date="2026-05-01"))
    items = team.owner.get(f"{team.path}/entries")["items"]
    assert [item["id"] for item in items] == [first["id"], second["id"]]


@pytest.mark.parametrize("stale", ["created", "deleted", "moved"])
def test_the_first_page_is_right_although_the_index_lags(team, monkeypatch, stale):
    """A global index can be some milliseconds behind the table."""
    entries = [team.expense(date=f"2026-06-0{k}") for k in range(1, 6)]
    for entry in entries[:4]:
        team.add(entry)
    ids = [entry["id"] for entry in reversed(entries)]
    old = list(store.query(f"GROUP#{team.id}", ("EXP#", "EXP#~"), index=True, newest_first=True))
    if stale == "created":
        team.add(entries[4])
    elif stale == "deleted":
        team.owner.delete(f"{team.path}/entries/{entries[3]['id']}", version=1)
        ids = ids[2:4]  # A page may be shorter than asked for, as long as it says that the list goes on.
    else:
        team.owner.put(f"{team.path}/entries/{entries[0]['id']}", body(entries[0], date="2026-06-10"))
        ids = [ids[4], *ids[1:4]]
    real, stale_part = store.query_parts, store.Part(old, goes_on=False)
    monkeypatch.setattr(
        store,
        "query_parts",
        lambda *a, **o: iter([stale_part]) if o.get("index") else real(*a, **o),
    )
    page = team.owner.get(team.path, entries=3)["page"]
    assert [item["id"] for item in page["items"]] == ids[:3]
    assert page["next"] == f"2026-06-0{ {'created': 3, 'deleted': 2, 'moved': 3}[stale] }_{ids[:3][-1]}"


@pytest.mark.parametrize("limit", [12, 100])
def test_large_bills_come_in_short_pages(team, limit):
    """The table returns at most 1 MB at once, and so does a page."""
    stored = store.get(store.entry_key(team.id, team.add()["id"]))
    assert stored
    ids = [stored["sk"].removeprefix("EXP#")]
    for _ in range(24):
        ids.append(team.world.id("ENTR"))
        data = {**stored["data"], "note": "x" * 90_000}
        big = {**stored, "sk": f"EXP#{ids[-1]}", "gsi1sk": f"EXP#2026-06-10#{ids[-1]}", "data": data}
        store.transact([store.add_item(big)])
    page = team.owner.get(team.path, entries=limit)["page"]
    sizes, found = [len(page["items"])], [item["id"] for item in page["items"]]
    while page["next"]:
        page = team.owner.get(f"{team.path}/entries", before=page["next"], limit=limit)
        sizes.append(len(page["items"]))
        found += [item["id"] for item in page["items"]]
    assert found == ids[::-1]
    assert max(sizes) <= 12
    assert min(sizes[:-1]) >= 10


@pytest.mark.usefixtures("world")
def test_at_most_five_thousand_entries(team):
    entry = team.add()
    store.transact([store.update_item(store.header_key(team.id), {}, add={"entries": 4998})])
    batch = {"entries": [team.expense(), team.expense()]}
    answer = team.owner.call("POST", f"{team.path}/entries/batch", batch)
    assert (answer.status, answer.code) == (409, "limit_reached")
    assert answer.body["error"]["fields"] == [{"path": "", "code": "entries"}]
    team.add()
    assert team.owner.call("POST", f"{team.path}/entries", team.expense()).code == "limit_reached"
    team.owner.delete(f"{team.path}/entries/{entry['id']}", version=1)
    team.add()
    assert team.owner.call("POST", f"{team.path}/entries/{entry['id']}/restore").code == "limit_reached"


def test_the_history_ends_after_fifty_changes(team):
    entry = team.expense()
    stored = team.add(entry)
    about = {key: stored[key] for key in ("id", "kind", "title", "category", "amount", "currency")}
    last, records = team.read()["lastActivityId"], []
    for _ in range(49):
        records.append(ledger.record(team.id, last, "entry.updated", None, entry=about))
        last = store.id_of(records[-1])
    store.transact([store.add_item(record) for record in records])
    path = f"{team.path}/entries/{entry['id']}"
    assert [record["type"] for record in team.owner.get(path)["history"]] == ["entry.updated"] * 49 + ["entry.created"]
    store.transact([store.add_item(ledger.record(team.id, last, "entry.deleted", None, entry=about))])
    history = team.owner.get(path)["history"]
    assert [record["type"] for record in history] == ["entry.deleted"] + ["entry.updated"] * 49
