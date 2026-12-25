"""Two people at the same moment. `meanwhile` lets the second act between the last read and the write of the first."""
# ruff: noqa: PLR2004

import pytest
from fairbuddy_api import store


@pytest.fixture
def ben(team):
    """Return the second person."""
    return team.join("Ben")


def test_two_entries_at_once_both_count(world, team, ben):
    world.meanwhile(lambda: team.add(by=ben))
    team.add()
    assert team.read()["entryCount"] == 2
    assert team.activity()[-2:] == ["entry.created"] * 2
    team.check_counters()


def test_two_people_change_the_same_entry(world, team, ben):
    entry = team.expense()
    team.add(entry)
    path = f"{team.path}/entries/{entry['id']}"
    changed = {**{key: value for key, value in entry.items() if key != "id"}, "version": 1}
    world.meanwhile(lambda: ben.put(path, {**changed, "title": "Ben"}))
    answer = team.owner.call("PUT", path, {**changed, "title": "Ada"})
    assert (answer.status, answer.code) == (409, "version_conflict")
    assert answer.body["error"]["current"]["title"] == "Ben"
    assert team.activity().count("entry.updated") == 1


def test_a_change_meets_a_deletion(world, team, ben):
    entry = team.expense()
    team.add(entry)
    path = f"{team.path}/entries/{entry['id']}"
    changed = {**{key: value for key, value in entry.items() if key != "id"}, "version": 1, "title": "Late"}
    world.meanwhile(lambda: ben.delete(path, version=1))
    assert team.owner.call("PUT", path, changed).code == "entry_deleted"
    assert set(team.balances().values()) == {0}
    team.check_counters()


def test_two_people_delete_the_same_entry(world, team, ben):
    entry = team.add()
    path = f"{team.path}/entries/{entry['id']}"
    world.meanwhile(lambda: ben.delete(path, version=1))
    assert team.owner.delete(path, version=1)["entry"]["version"] == 2
    assert team.activity().count("entry.deleted") == 1
    team.check_counters()


def test_two_people_restore_the_same_entry(world, team, ben):
    entry = team.add()
    path = f"{team.path}/entries/{entry['id']}"
    team.owner.delete(path, version=1)
    world.meanwhile(lambda: ben.post(f"{path}/restore", status=200))
    assert team.owner.post(f"{path}/restore", status=200)["entry"]["version"] == 3
    assert team.read()["entryCount"] == 1
    team.check_counters()


def test_a_photo_never_conflicts_with_a_change(world, team, ben):
    entry = team.expense()
    team.add(entry)
    path = f"{team.path}/entries/{entry['id']}"
    changed = {**{key: value for key, value in entry.items() if key != "id"}, "version": 1, "title": "New"}
    image = world.upload(team.id, world.id("FMAG"))
    world.meanwhile(lambda: ben.put(f"{path}/image", {"imageId": image}))
    after = team.owner.put(path, changed)["entry"]
    assert (after["title"], after["version"]) == ("New", 2)
    stored = team.owner.get(path)["entry"]
    assert (stored["title"], stored["imageId"]) == ("New", image)


def test_a_photo_of_an_entry_that_was_just_deleted(world, team, ben):
    entry = team.add()
    path = f"{team.path}/entries/{entry['id']}"
    image = world.upload(team.id, world.id("FMAG"))
    world.meanwhile(lambda: ben.delete(path, version=1))
    assert team.owner.call("PUT", f"{path}/image", {"imageId": image}).code == "entry_deleted"


def test_a_confirmation_meets_a_change(world, team, ben):
    """Ben confirms 500, but at this moment it becomes 900. That is not what he confirmed."""
    payment = team.payment("Ada", "Ben", 500)
    team.add(payment)
    path = f"{team.path}/entries/{payment['id']}"
    changed = {**team.payment("Ada", "Ben", 900), "version": 1}
    del changed["id"]
    world.meanwhile(lambda: team.owner.put(path, changed))
    after = ben.post(f"{path}/confirm", status=200)["entry"]
    assert (after["amount"], after["confirmed"]) == (900, True)


@pytest.mark.parametrize("name", ["Mia", "Ben"])
@pytest.mark.usefixtures("ben")
def test_somebody_goes_while_an_entry_names_them(world, team, name):
    world.meanwhile(lambda: team.add(team.expense(people=f"Ada {name}")))
    answer = team.owner.call("DELETE", f"{team.path}/members/{team.spots[name]}")
    if name == "Mia":
        assert answer.code == "spot_in_use"
    else:
        assert answer.body["members"][1]["account"] is False
    assert team.member(name)["balance"] == -1500
    team.check_counters()


def test_an_entry_names_somebody_who_goes(world, team):
    world.meanwhile(lambda: team.owner.delete(f"{team.path}/members/{team.spots['Mia']}"))
    answer = team.owner.call("POST", f"{team.path}/entries", team.expense())
    assert (answer.status, answer.fields) == (422, {"split.members": "unknown_member"})
    assert team.read()["entryCount"] == 0


def test_leaving_while_an_entry_names_me(world, team, ben):
    world.meanwhile(team.add)
    ben.delete(f"{team.path}/members/{team.spots['Ben']}", 204)
    assert (team.member("Ben")["account"], team.member("Ben")["balance"]) == (False, -1000)
    team.check_counters()


def test_claiming_while_my_spot_is_used(world, team):
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    eve = world.person("Eve")
    team.spots["Eve"] = world.id("MEMB")
    eve.post(f"/invites/{code}/join", {"new": {"id": team.spots["Eve"], "name": "Eve"}}, 200)
    world.meanwhile(team.add)
    answer = eve.call("POST", f"{team.path}/members/{team.spots['Mia']}/claim")
    assert answer.code == "spot_in_use"
    team.check_counters()


def test_two_people_claim_the_same_spot(world, team):
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    eve, jonas = world.person("Eve"), world.person("Jonas")
    claim = {"claim": team.spots["Mia"]}
    world.meanwhile(lambda: jonas.post(f"/invites/{code}/join", claim, 200))
    assert eve.call("POST", f"/invites/{code}/join", claim).code == "spot_taken"
    assert eve.get("/home")["groups"] == []
    assert jonas.get(team.path)["group"]["me"] == team.spots["Mia"]


def test_a_code_is_reset_while_somebody_joins(world, team):
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    eve = world.person("Eve")
    world.meanwhile(lambda: team.owner.post(f"{team.path}/invite", {"reset": True}, 200))
    assert eve.call("POST", f"/invites/{code}/join", {"claim": team.spots["Mia"]}).code == "invite_invalid"
    assert eve.get("/home")["groups"] == []


@pytest.mark.parametrize("what", ["entry", "rule"])
def test_the_currency_changes_while_something_is_added(world, team, what):
    template = {
        "title": "Rent",
        "note": "",
        "category": "home",
        "amount": 100,
        "payers": {team.spots["Ada"]: 100},
        "split": {"mode": "equal", "members": [team.spots["Ada"]]},
    }
    rule = {"id": world.id("RENT"), "every": "month", "start": "2027-01-01", "end": None, "template": template}
    rival = {"entry": team.add, "rule": lambda: team.owner.post(f"{team.path}/rules", rule)}[what]
    world.meanwhile(rival)
    assert team.owner.call("PATCH", team.path, {"version": 1, "currency": "CHF"}).status == 409
    assert team.read()["currency"] == "EUR"


def test_an_entry_in_a_currency_that_changes(world, team):
    world.meanwhile(lambda: team.owner.patch(team.path, {"version": 1, "currency": "CHF"}))
    assert team.add()["baseCurrency"] == "CHF"


def test_the_last_free_place(world, team):
    store.transact([store.update_item(store.header_key(team.id), {}, add={"entries": 4999})])
    world.meanwhile(team.add)
    assert team.owner.call("POST", f"{team.path}/entries", team.expense()).code == "limit_reached"
    assert team.read()["entryCount"] == 5000


def test_a_deleted_group_takes_nothing_more(world, team, ben):
    version = team.read()["version"]
    world.meanwhile(lambda: team.owner.delete(team.path, 204, version=version))
    assert ben.call("POST", f"{team.path}/entries", team.expense()).code == "not_found"
    assert not world.items(f"GROUP#{team.id} EXP#")


def test_removed_while_writing(world, team, ben):
    world.meanwhile(lambda: team.owner.delete(f"{team.path}/members/{team.spots['Ben']}"))
    assert ben.call("POST", f"{team.path}/entries", team.expense(people="Ada")).code == "not_found"
    assert team.read()["entryCount"] == 0


def test_the_same_request_twice_at_the_same_moment(world, team):
    """The answer to the first is still on its way when the browser asks again."""
    entry = team.expense()
    world.meanwhile(lambda: team.add(entry))
    assert team.owner.call("POST", f"{team.path}/entries", entry).status == 200
    group = {"id": world.id("GRQP"), "name": "Flat", "emoji": "🏠", "color": "sky", "currency": "EUR"}
    group |= {"me": {"id": world.id("MEMB"), "name": "Ada"}, "members": []}
    world.meanwhile(lambda: team.owner.post("/groups", group))
    assert team.owner.call("POST", "/groups", group).status == 200
    assert team.read()["entryCount"] == 1
    team.check_counters()


def test_rivals_who_never_stop(world, team):
    versions = iter(range(1, 9))
    world.meanwhile(lambda: team.owner.patch(team.path, {"version": (v := next(versions)), "name": f"{v}"}), times=3)
    answer = team.owner.call("POST", f"{team.path}/entries", team.expense())
    assert (answer.status, answer.code, answer.headers["Retry-After"]) == (503, "busy", "1")
    assert team.read()["entryCount"] == 0


@pytest.mark.parametrize("path", ["confirm", "delete", "change", "restore"])
def test_a_confirmation_counts_once(world, team, ben, path):
    """It leaves the version alone, so the others have to notice it by itself."""
    payment = team.payment("Ada", "Ben", 500)
    team.add(payment)
    team.add(team.payment("Ada", "Ben", 100))
    where = f"{team.path}/entries/{payment['id']}"
    assert team.waiting(ben) == (2, 2)
    if path == "restore":
        team.owner.delete(where, version=1)
        world.meanwhile(lambda: ben.call("POST", f"{where}/confirm"))
        team.owner.post(f"{where}/restore", status=200)
        assert team.waiting(ben) == (2, 2)
    else:
        world.meanwhile(lambda: ben.post(f"{where}/confirm", status=200))
        if path == "confirm":
            ben.post(f"{where}/confirm", status=200)
        elif path == "delete":
            ben.delete(where, version=1)
            assert team.last_record()["changes"] == []
        else:
            changed = {**team.payment("Ada", "Ben", 900), "version": 1}
            del changed["id"]
            team.owner.put(where, changed)
        assert team.waiting(ben) == ((2, 2) if path == "change" else (1, 1))
    team.check_counters()


@pytest.mark.parametrize("rival", ["change", "delete"])
def test_what_is_confirmed_is_gone(world, team, ben, rival):
    payment = team.payment("Ada", "Ben", 500)
    team.add(payment)
    where = f"{team.path}/entries/{payment['id']}"
    changed = {**team.payment("Ada", "Mia", 900), "version": 1}
    del changed["id"]
    world.meanwhile(
        lambda: team.owner.put(where, changed) if rival == "change" else team.owner.delete(where, version=1),
    )
    code = {"change": "not_yours", "delete": "entry_deleted"}[rival]
    assert ben.call("POST", f"{where}/confirm").code == code
    assert team.waiting(ben) == (0, 0)
    team.check_counters()


def rule_for(world, team, *people):
    template = {
        "title": "Rent",
        "note": "",
        "category": "home",
        "amount": 100,
        "payers": {team.spots["Ada"]: 100},
        "split": {"mode": "equal", "members": [team.spots[name] for name in people]},
    }
    return {"id": world.id("RENT"), "every": "month", "start": "2026-07-01", "end": None, "template": template}


def test_somebody_goes_while_a_rule_names_them(world, team):
    rule = rule_for(world, team, "Ada", "Mia")
    world.meanwhile(lambda: team.owner.post(f"{team.path}/rules", rule))
    team.owner.delete(f"{team.path}/members/{team.spots['Mia']}")
    assert team.member("Mia")["archived"] is True


def test_a_rule_names_somebody_who_goes(world, team):
    world.meanwhile(lambda: team.owner.delete(f"{team.path}/members/{team.spots['Mia']}"))
    answer = team.owner.call("POST", f"{team.path}/rules", rule_for(world, team, "Ada", "Mia"))
    assert answer.fields == {"template.split.members": "unknown_member"}


def test_claiming_while_a_rule_creates_something(world, team):
    """Ben claims a spot, and at this moment somebody opens the group and the rule names his old one in an entry."""
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    eve = world.person("Eve")
    team.spots["Eve"] = world.id("MEMB")
    eve.post(f"/invites/{code}/join", {"new": {"id": team.spots["Eve"], "name": "Eve"}}, 200)
    team.owner.post(f"{team.path}/rules", rule_for(world, team, "Ada", "Eve"))
    claim = f"{team.path}/members/{team.spots['Mia']}/claim"
    world.pass_days(16)
    world.meanwhile(lambda: team.owner.get("/home"))
    assert eve.call("POST", claim).code == "spot_in_use"
    team.check_counters()


def test_claiming_while_a_rule_changes(world, team):
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    eve = world.person("Eve")
    team.spots["Eve"] = world.id("MEMB")
    eve.post(f"/invites/{code}/join", {"new": {"id": team.spots["Eve"], "name": "Eve"}}, 200)
    rule = rule_for(world, team, "Ada", "Eve")
    team.owner.post(f"{team.path}/rules", rule)
    changed = {**rule, "every": "week", "status": "active", "version": 1}
    del changed["id"]
    world.meanwhile(lambda: team.owner.put(f"{team.path}/rules/{rule['id']}", changed))
    eve.post(f"{team.path}/members/{team.spots['Mia']}/claim", status=200)
    (stored,) = team.owner.get(f"{team.path}/rules")["items"]
    assert (stored["every"], stored["version"]) == ("week", 3)
    assert stored["template"]["split"]["members"] == [team.spots["Ada"], team.spots["Mia"]]


@pytest.mark.usefixtures("sign_in_deleted")
@pytest.mark.parametrize("what", ["member", "group"])
def test_adding_somebody_who_deletes_their_account(world, team, ben, what):
    other = world.group(team.owner)
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    member = {"id": world.id("MEMB"), "name": "Ben", "known": known}
    group = {"id": world.id("GRQP"), "name": "Flat", "emoji": "🏠", "color": "sky", "currency": "EUR"}
    group |= {"me": {"id": world.id("MEMB"), "name": "Ada"}, "members": [member]}
    path, sent = {"member": (f"{other.path}/members", member), "group": ("/groups", group)}[what]
    world.meanwhile(lambda: ben.delete("/me", 204))
    answer = team.owner.call("POST", path, sent)
    assert (answer.status, list(answer.fields.values())) == (422, ["known_person"])
    assert world.items(f"USER#{ben.user}") == [f"USER#{ben.user} PROFILE"]


def test_the_link_is_renewed_while_somebody_is_removed(world, team, ben):
    """Ben resets nothing, but asks for the code at the very moment. The one he gets stops working as well."""
    world.pass_days(31)
    codes = []
    world.meanwhile(lambda: codes.append(ben.post(f"{team.path}/invite", {"reset": False}, 200)["code"]))
    team.owner.delete(f"{team.path}/members/{team.spots['Ben']}")
    answer = ben.call("POST", f"/invites/{codes[0]}/join", {"claim": team.spots["Mia"]})
    assert answer.code == "invite_invalid"
    assert world.items("INVITE#") == []
