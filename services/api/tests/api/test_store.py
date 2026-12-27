"""Adding, updating and deleting items: tickets #8, #9 and #10."""
# ruff: noqa: PLR2004

import pytest
from botocore.exceptions import ClientError
from fairbuddy_api import store
from fairbuddy_api.errors import ApiError, Refusal
from fairbuddy_api.store import ChangedError, Key

from services.api.local import TABLE

KEY = Key("GROUP#g", "RULE#1")
ENTRY = Key("GROUP#g", "EXP#1")


@pytest.fixture(autouse=True)
def table(world):
    """Every test here needs the table."""
    return world


def add(key=KEY, **attributes):
    store.transact([store.add_item(store.new_item(key, version=1, **attributes))])


def read(key=KEY):
    """Read an item that is there."""
    item = store.get(key)
    assert item
    return item


def test_what_is_added_can_be_read():
    data = {"text": "Zoë 🦊", "list": [1, None, True], "nested": {"a": 1}}
    add(data=data, count=-5, flag=True, name="x", missing=None)
    assert store.get(KEY) == {
        "pk": KEY.pk,
        "sk": KEY.sk,
        "version": 1,
        "data": data,
        "count": -5,
        "flag": True,
        "name": "x",
    }


def test_adding_twice_changes_nothing():
    add(name="first")
    with pytest.raises(ChangedError):
        add(name="second")
    assert read()["name"] == "first"


def test_an_update_raises_the_version():
    add(name="old", gone="x", count=1)
    store.transact([store.update_item(KEY, {"name": "new", "gone": None}, 1, add={"count": 2, "nothing": 0})])
    assert store.get(KEY) == {**store.new_item(KEY), "version": 2, "name": "new", "count": 3}


@pytest.mark.parametrize("version", [0, 2])
def test_an_update_of_another_version_is_refused(version):
    add(name="old")
    with pytest.raises(ChangedError):
        store.transact([store.update_item(KEY, {"name": "new"}, version)])
    assert read()["name"] == "old"


def test_an_update_never_creates_an_item():
    for action in (store.update_item(KEY, {"name": "x"}), store.update_item(KEY, {}, add={"count": 1})):
        with pytest.raises(ChangedError):
            store.transact([action])
    assert store.get(KEY) is None


@pytest.mark.parametrize(
    ("seen", "holds"),
    [
        ({"count": 1}, True),
        ({"count": 2}, False),
        ({"count": 0}, False),
        ({"other": 0}, True),
        ({"zero": 0}, True),
        ({"other": None}, True),
        ({"count": None}, False),
        ({"count": store.Below(2)}, True),
        ({"count": store.Below(1)}, False),
        ({"count": store.Ended(1)}, True),
        ({"count": store.Ended(0)}, False),
        ({"other": store.Ended(0)}, True),
        ({"count": 1, "other": 1}, False),
        ({"no": False}, True),
        ({"yes": False}, False),
        ({"other": False}, False),
        ({"yes": True}, True),
    ],
)
def test_conditions(seen, holds):
    add(count=1, zero=0, no=False, yes=True)
    actions = [
        store.update_item(KEY, {"name": "x"}, seen=seen),
        store.check_item(KEY, seen),
        store.put_item(store.new_item(KEY, version=1), seen),
        store.remove_item(KEY, seen),
    ]
    for action in actions:
        if holds:
            store.transact([action])
            store.transact([store.put_item(store.new_item(KEY, version=1, count=1, zero=0, no=False, yes=True))])
        else:
            with pytest.raises(ChangedError):
                store.transact([action])


def test_delete_removes_an_item_of_this_version():
    add()
    with pytest.raises(ChangedError):
        store.transact([store.delete_item(KEY, 2)])
    store.transact([store.delete_item(KEY, 1)])
    assert store.get(KEY) is None
    with pytest.raises(ChangedError):
        store.transact([store.delete_item(KEY, 1)])


def test_delete_only_marks_an_entry():
    with pytest.raises(ChangedError):
        store.transact([store.delete_item(ENTRY, 1)])
    add(ENTRY, name="x")
    with pytest.raises(ChangedError):
        store.transact([store.delete_item(ENTRY, 2)])
    store.transact([store.delete_item(ENTRY, 1)])
    marked = read(ENTRY)
    assert (marked["name"], marked["version"], marked["deletedAt"]) == ("x", 2, "2026-06-15T12:00:00Z")
    assert (marked["gsi1pk"], marked["gsi1sk"]) == ("DUE", "2026-07-15#EXP#g#1")
    with pytest.raises(ChangedError):
        store.transact([store.delete_item(ENTRY, 2)])
    assert store.get(ENTRY) == marked


def test_all_or_nothing():
    add()
    other = store.new_item(ENTRY, version=1)
    with pytest.raises(ChangedError):
        store.transact([store.add_item(other), store.update_item(KEY, {"name": "x"}, 7)])
    assert store.get(ENTRY) is None


def test_batch_get_keeps_the_order_and_the_gaps():
    keys = [Key("P", f"{k:03}") for k in range(150)]
    for part in (keys[:75], keys[75:]):
        store.transact([store.add_item(store.new_item(key)) for key in part if key.sk != "120"])
    found = store.batch_get([*reversed(keys), keys[0]])
    assert [item and item["sk"] for item in found] == [
        *(None if key.sk == "120" else key.sk for key in reversed(keys)),
        "000",
    ]
    assert store.batch_get([]) == []


def test_query_reads_page_after_page_but_only_as_needed(monkeypatch):
    store.transact([store.add_item(store.new_item(Key("P", f"{k:03}"))) for k in range(20)])
    calls = []
    query = store.client.query
    monkeypatch.setattr(store.client, "query", lambda **request: calls.append(1) or query(**request))
    assert [item["sk"] for item in store.query("P", page=6)] == [f"{k:03}" for k in range(20)]
    assert len(calls) == 4
    found = store.query("P", ("005", "015"), newest_first=True, page=6)
    assert next(found)["sk"] == "015"
    assert len(calls) == 5


def test_what_people_do_all_the_time_takes_two_requests(world, team, monkeypatch):
    """Every request to the table costs some milliseconds."""
    team.add()
    world.pass_days(1)
    calls = []
    for operation in ("get_item", "batch_get_item", "query", "transact_write_items"):
        real = getattr(store.client, operation)
        monkeypatch.setattr(store.client, operation, lambda real=real, **request: calls.append(1) or real(**request))

    def count(request):
        calls.clear()
        request()
        return len(calls)

    assert count(lambda: team.owner.get("/home")) == 2
    assert count(lambda: team.owner.get(team.path, entries=50)) == 2
    assert count(lambda: team.owner.get(team.path, known=1)) == 1
    assert count(team.add) == 2
    path = f"{team.path}/members"
    spot = world.id("MEMB")
    assert count(lambda: team.owner.post(path, {"id": spot, "name": "Jonas"})) == 2
    assert count(lambda: team.owner.delete(f"{path}/{spot}")) == 2


def refused(*codes):
    error = {"Error": {"Code": "TransactionCanceledException", "Message": ""}}
    reasons = {"CancellationReasons": [{"Code": code} for code in codes]}
    return store.client.exceptions.TransactionCanceledException({**error, **reasons}, "TransactWriteItems")


def fail(monkeypatch, operation, failures):
    """Let an operation fail with these errors first."""
    call = getattr(store.client, operation)
    calls = []

    def run(**request):
        calls.append(request)
        if len(calls) <= len(failures):
            raise failures[len(calls) - 1]
        return call(**request)

    monkeypatch.setattr(store.client, operation, run)
    return calls


def test_rivals_are_tried_again(monkeypatch):
    waits = []
    monkeypatch.setattr("time.sleep", waits.append)
    calls = fail(monkeypatch, "transact_write_items", [refused("None", "TransactionConflict")] * 5)
    add()
    assert store.get(KEY)
    assert len(calls) == 6
    assert len(waits) == 5
    assert all(0.02 <= wait <= 0.2 for wait in waits)


def test_but_not_forever(monkeypatch):
    calls = fail(monkeypatch, "transact_write_items", [refused("TransactionConflict")] * 9)
    with pytest.raises(ApiError) as caught:
        add()
    assert caught.value.code is Refusal.BUSY
    assert len(calls) == 6
    assert store.get(KEY) is None


@pytest.mark.parametrize("code", ["ThrottlingError", "ProvisionedThroughputExceeded"])
def test_a_throttled_write_is_tried_again(monkeypatch, code):
    calls = fail(monkeypatch, "transact_write_items", [refused(code, "None")])
    add()
    assert len(calls) == 2


def test_a_failed_condition_counts_more_than_a_conflict(monkeypatch):
    calls = fail(monkeypatch, "transact_write_items", [refused("TransactionConflict", "ConditionalCheckFailed")])
    with pytest.raises(ChangedError):
        add()
    assert len(calls) == 1


def test_a_mistake_of_ours_is_not_repeated(monkeypatch):
    calls = fail(monkeypatch, "transact_write_items", [refused("ValidationError")])
    with pytest.raises(ClientError):
        add()
    assert len(calls) == 1


def test_a_change_is_decided_anew_three_times():
    reads = []

    @store.until_unchanged
    def change(rivals):
        reads.append(rivals)
        if len(reads) <= rivals:
            raise ChangedError
        return "done"

    assert change(2) == "done"
    assert len(reads) == 3
    reads.clear()
    with pytest.raises(ApiError) as caught:
        change(3)
    assert caught.value.code is Refusal.BUSY


@pytest.mark.parametrize("gives_up", [False, True])
def test_what_the_table_leaves_out_is_asked_for_again(monkeypatch, gives_up):
    """A busy table answers a part of a batch and names the rest."""
    keys = [Key("P", str(k)) for k in range(5)]
    store.transact([store.add_item(store.new_item(key)) for key in keys])
    read, write = store.client.batch_get_item, store.client.batch_write_item
    name = TABLE

    def read_one(RequestItems):  # noqa: N803
        keys = RequestItems[name]["Keys"]
        taken, left = ([], keys) if gives_up else (keys[:1], keys[1:])
        answer = read(RequestItems={name: {"Keys": taken}}) if taken else {"Responses": {}}
        return {**answer, "UnprocessedKeys": {name: {"Keys": left}} if left else {}}

    def write_one(RequestItems):  # noqa: N803
        requests = RequestItems[name]
        if gives_up:
            return {"UnprocessedItems": RequestItems}
        write(RequestItems={name: requests[:1]})
        return {"UnprocessedItems": {name: requests[1:]} if requests[1:] else {}}

    monkeypatch.setattr(store.client, "batch_get_item", read_one)
    monkeypatch.setattr(store.client, "batch_write_item", write_one)
    if gives_up:
        for call in (store.batch_get, store.remove_all):
            with pytest.raises(ApiError) as caught:
                call(keys)
            assert caught.value.code is Refusal.BUSY
    else:
        assert [item and item["sk"] for item in store.batch_get(keys)] == list("01234")
        store.remove_all(keys)
        assert list(store.query("P")) == []


def test_an_entry_is_marked_only_as_it_was_seen():
    add(ENTRY, confirmed=False)
    with pytest.raises(ChangedError):
        store.transact([store.delete_item(ENTRY, 1, seen={"confirmed": True})])
    store.transact([store.delete_item(ENTRY, 1, seen={"confirmed": False})])
    assert read(ENTRY)["deletedAt"]
