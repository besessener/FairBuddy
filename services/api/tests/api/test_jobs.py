"""What runs without anybody waiting."""

import pytest
from fairbuddy_api import members, store

SWEEP = {"job": "sweep"}


def test_a_deleted_entry_is_purged_after_thirty_days(world, team):
    entry = team.add(team.expense(people="Ada Mia"))
    kept = team.add(team.expense(people="Ada Ben"))
    path = f"{team.path}/entries/{entry['id']}"
    team.owner.put(f"{path}/image", {"imageId": world.upload(team.id, world.id("FMAG"))})
    team.owner.delete(path, version=1)
    world.pass_days(30)
    assert world.run(SWEEP) == {"purged": 0, "failed": 0}
    world.pass_days(1)
    revision = team.read()["revision"]
    assert world.run(SWEEP) == {"purged": 1, "failed": 0}
    assert team.owner.call("GET", path).code == "not_found"
    assert not [key for key in world.images() if key.startswith("images/")]
    assert team.read()["revision"] == revision + 1
    assert (team.member("Mia")["used"], team.member("Ben")["used"]) == (False, True)
    assert team.owner.get(f"{team.path}/entries/{kept['id']}")["entry"] == kept
    team.check_counters()
    assert world.run(SWEEP) == {"purged": 0, "failed": 0}


def test_nothing_is_left_of_a_spot_that_disappears(world, team):
    ben = team.join("Ben")

    def pay_and_forget(name):
        payment = team.add(team.payment("Ada", name, 500))
        team.owner.delete(f"{team.path}/entries/{payment['id']}", version=1)
        world.pass_days(31)
        assert world.run(SWEEP) == {"purged": 1, "failed": 0}

    pay_and_forget("Ben")
    ben.post(f"{team.path}/members/{team.spots['Mia']}/claim", status=200)
    assert team.spots["Ben"] not in str(world.stored(store.header_key(team.id)))
    pay_and_forget("Mia")
    ben.delete(f"{team.path}/members/{team.spots['Mia']}", 204)
    assert team.spots["Mia"] not in str(world.stored(store.header_key(team.id)))


def test_what_comes_back_stays(world, team):
    entry = team.add()
    path = f"{team.path}/entries/{entry['id']}"
    team.owner.delete(path, version=1)
    team.owner.post(f"{path}/restore", status=200)
    world.pass_days(40)
    assert world.run(SWEEP) == {"purged": 0, "failed": 0}
    team.owner.delete(path, version=3)
    world.pass_days(31)
    assert world.run(SWEEP) == {"purged": 1, "failed": 0}


@pytest.mark.parametrize("moment", ["before the read", "before the write"])
def test_a_restore_wins_against_the_sweep(world, team, monkeypatch, moment):
    entry = team.add()
    path = f"{team.path}/entries/{entry['id']}"
    team.owner.delete(path, version=1)
    world.pass_days(31)

    def restore():
        team.owner.post(f"{path}/restore", status=200)

    if moment == "before the write":
        world.meanwhile(restore)
    else:
        stale = list(store.query("DUE", index=True))
        restore()
        monkeypatch.setattr(store, "query", lambda *_, **__: iter(stale))
    assert world.run(SWEEP) == {"purged": 0, "failed": 0}
    monkeypatch.undo()
    assert team.owner.get(path)["entry"]["deletedAt"] is None
    team.check_counters()


def test_a_deleted_group_is_purged_with_everything(world, team):
    ben = team.join("Ben")
    other = world.group(ben)
    before = [key for key in world.items() if other.id in key or "PROFILE" in key]
    entry = team.add()
    image = world.upload(team.id, world.id("FMAG"))
    team.owner.put(f"{team.path}/entries/{entry['id']}/image", {"imageId": image})
    theirs = world.upload(other.id, world.id("FMAG"))
    team.owner.post(f"{team.path}/entries/batch", {"entries": [team.expense() for _ in range(26)]}, 200)
    team.owner.delete(team.path, 204, version=team.read()["version"])
    world.pass_days(31)
    assert world.run(SWEEP) == {"purged": 1, "failed": 0}
    assert world.items() == before
    assert world.images() == [f"pending/{other.id}/{theirs}.jpg"]


def test_an_empty_group_goes_with_the_next_sweep(world, team):
    team.owner.delete(f"{team.path}/members/{team.spots['Ada']}", 204)
    assert world.run(SWEEP) == {"purged": 1, "failed": 0}
    assert world.items() == [f"USER#{team.owner.user} PROFILE"]


@pytest.mark.usefixtures("sign_in_deleted")
def test_the_mark_of_a_deleted_account_goes_after_two_days(world, ada):
    ada.delete("/me", 204)
    world.pass_days(2)
    world.run(SWEEP)
    assert world.items()
    world.pass_days(1)
    assert world.run(SWEEP) == {"purged": 1, "failed": 0}
    assert world.items() == []


@pytest.mark.usefixtures("sign_in_deleted")
def test_the_sweep_finishes_a_deletion_that_stopped_halfway(world, team, monkeypatch):
    """Nobody can sign in to repeat it. Without this the account would be back in its groups after the mark is gone."""
    ben = team.join("Ben")
    team.add()
    alone = world.group(ben)

    def fail(*_):
        raise RuntimeError

    with monkeypatch.context() as broken:
        broken.setattr(members, "forget_account", fail)
        assert ben.call("DELETE", "/me").code == "internal"
    assert ben.call("GET", "/home").code == "account_deleted"
    assert team.member("Ben")["account"] is True
    world.pass_days(3)
    assert world.run(SWEEP)["failed"] == 0
    spot = team.member("Ben")
    assert (spot["account"], spot["balance"]) == (False, -1000)
    assert world.items(f"USER#{ben.user}") == []
    assert world.stored(store.header_key(alone.id))["gsi1pk"] == "DUE"


def test_one_failure_does_not_stop_the_sweep(world, team, monkeypatch, caplog):
    entries = [team.add() for _ in range(3)]
    for entry in entries:
        team.owner.delete(f"{team.path}/entries/{entry['id']}", version=1)
    world.pass_days(31)
    write = store.transact

    def fail_once(_):
        monkeypatch.setattr(store, "transact", write)
        msg = "unexpected"
        raise RuntimeError(msg)

    monkeypatch.setattr(store, "transact", fail_once)
    assert world.run(SWEEP) == {"purged": 2, "failed": 1}
    assert "purge_failed" in caplog.text
    assert world.run(SWEEP) == {"purged": 1, "failed": 0}
    team.check_counters()


def test_the_sweep_stops_in_time(world, team):
    for _ in range(3):
        team.owner.delete(f"{team.path}/entries/{team.add()['id']}", version=1)
    world.pass_days(31)
    assert world.run(SWEEP, 3000, 2999) == {"purged": 1, "failed": 0}
    assert world.run(SWEEP) == {"purged": 2, "failed": 0}


def test_rebuild_repairs_the_counters(world, team, caplog):
    team.add()
    team.owner.delete(f"{team.path}/entries/{team.add()['id']}", version=1)
    right = {**team.read(), "revision": 0}
    assert world.run({"job": "rebuild", "groupId": team.id}) == {"found": True, "corrected": 0}
    assert "balance_drift" not in caplog.text
    ada, ben, _ = team.spots.values()
    broken = {f"bal#{ada}": 7, f"bal#{ben}": None, f"use#{ben}": 5, "entries": 9, f"use#{world.id('MEMB')}": 1}
    broken |= {f"wait#{ada}": -1}
    store.transact([store.update_item(store.header_key(team.id), broken)])
    drifted = team.owner.get(team.path)
    assert (drifted["group"]["entryCount"], drifted["transfers"]) == (9, [])
    assert drifted["group"]["toConfirm"] == 0
    assert "balance_drift" in caplog.text
    assert world.run({"job": "rebuild", "groupId": team.id}) == {"found": True, "corrected": 6}
    assert {**team.read(), "revision": 0} == right
    team.check_counters()


def test_rebuild_counts_what_was_written_meanwhile(world, team):
    team.add()
    store.transact([store.update_item(store.header_key(team.id), {"entries": 9})])
    world.meanwhile(team.add)
    assert world.run({"job": "rebuild", "groupId": team.id})["corrected"] == 1
    team.check_counters()


def test_jobs_that_do_not_exist(world):
    assert world.run({"job": "rebuild", "groupId": world.id("GRQP")}) == {"found": False}
    with pytest.raises(ValueError, match="Unknown job"):
        world.run({"job": "nope"})
