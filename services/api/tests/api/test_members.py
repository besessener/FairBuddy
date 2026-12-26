"""Spots: who sits on them, and what happens when somebody goes."""
# ruff: noqa: PLR2004

import pytest
from fairbuddy_api import members, store


def leave(person, team, name):
    return person.delete(f"{team.path}/members/{team.spots[name]}", 204)


def future_rule(team, payer, people):
    rule = team.rule(payer, people)
    team.owner.post(f"{team.path}/rules", rule)
    return rule


def test_add_a_member(world, team):
    member = {"id": world.id("MEMB"), "name": " Jonas "}
    group = team.owner.post(f"{team.path}/members", member)
    assert group["members"][-1] == {
        "id": member["id"],
        "name": "Jonas",
        "emoji": None,
        "color": group["members"][-1]["color"],
        "imageId": None,
        "account": False,
        "owner": False,
        "archived": False,
        "personId": None,
        "balance": 0,
        "used": False,
    }
    assert group["version"] == 2
    before = world.dump()
    assert team.owner.post(f"{team.path}/members", member, 200) == group
    assert world.dump() == before
    assert team.activity()[-1] == "member.added"


def test_add_somebody_i_know(world, team):
    team.join("Ben")
    other = world.group(team.owner, "Jonas")
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    member = {"id": world.id("MEMB"), "name": "Benjamin", "known": known}
    added = team.owner.post(f"{other.path}/members", member)["members"][-1]
    assert (added["name"], added["account"], added["emoji"]) == ("Benjamin", True, "🦊")
    ben = world.account("Ben")
    assert ben.get("/home")["groups"][-1]["id"] == other.id
    group = ben.get(other.path)["group"]
    assert group["unread"] == group["activityCount"] == 2
    answer = team.owner.call("POST", f"{other.path}/members", {**member, "id": world.id("MEMB")})
    assert (answer.status, answer.code) == (409, "already_member")

    wanted = {"id": world.id("GRQP"), "name": "Third", "emoji": "🏠", "color": "sky", "currency": "EUR"}
    wanted |= {"me": {"id": world.id("MEMB"), "name": "Ada"}, "members": [{**member, "id": world.id("MEMB")}]}
    group = team.owner.post("/groups", wanted)
    assert [m["account"] for m in group["members"]] == [True, True]
    assert ben.get(f"/groups/{group['id']}")["group"]["unread"] == 1
    twice = [{**member, "id": world.id("MEMB")}, {**member, "id": world.id("MEMB")}]
    answer = team.owner.call("POST", "/groups", {**wanted, "id": world.id("GRQP"), "members": twice})
    assert answer.code == "already_member"


def test_nobody_can_add_strangers(world, team):
    team.join("Ben")
    eve = world.group(world.person("Eve"), "Someone")
    ghost = {"groupId": world.id("GRQP"), "memberId": world.id("MEMB")}
    foreign = {"groupId": team.id, "memberId": team.spots["Ben"]}
    not_there = {"groupId": eve.id, "memberId": world.id("MEMB")}
    open_spot = {"groupId": eve.id, "memberId": eve.spots["Someone"]}
    myself = {"groupId": eve.id, "memberId": eve.spots["Ada"]}
    before = world.dump()
    for known in (ghost, foreign, not_there, open_spot, myself):
        member = {"id": world.id("MEMB"), "name": "Ben", "known": known}
        answer = eve.owner.call("POST", f"{eve.path}/members", member)
        assert (answer.status, answer.fields) == (422, {"known": "known_person"})
        wanted = {"id": world.id("GRQP"), "name": "X", "emoji": "🏠", "color": "sky", "currency": "EUR"}
        wanted |= {"me": {"id": world.id("MEMB"), "name": "Eve"}, "members": [member]}
        assert eve.owner.call("POST", "/groups", wanted).fields == {"members.0.known": "known_person"}
    assert world.dump() == before


def test_nobody_is_put_into_ever_more_groups(world, team):
    """Otherwise one person could fill up the account of another, who then could not make or join any group."""
    ben = team.join("Ben")
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}

    def add_ben(group):
        member = {"id": world.id("MEMB"), "name": "Ben", "known": known}
        return team.owner.call("POST", f"{group.path}/members", member)

    groups = [world.group(team.owner) for _ in range(12)]
    assert [add_ben(group).status for group in groups[:10]] == [201] * 10
    answer = add_ben(groups[10])
    assert (answer.status, answer.body["error"]["fields"]) == (409, [{"path": "known", "code": "groups"}])
    world.group(ben)
    ben.patch(f"{groups[0].path}/me", {"seen": 1}, 204)
    assert add_ben(groups[10]).status == 201
    assert add_ben(groups[11]).code == "limit_reached"


def test_people_of_a_deleted_group_are_not_known(world, team):
    team.join("Ben")
    other = world.group(team.owner)
    team.owner.delete(team.path, 204, version=team.read()["version"])
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    answer = team.owner.call("POST", f"{other.path}/members", {"id": world.id("MEMB"), "name": "Ben", "known": known})
    assert answer.fields == {"known": "known_person"}


def test_rename(world, team):
    ben = team.join("Ben")
    path = f"{team.path}/members/"
    renamed = ben.patch(path + team.spots["Mia"], {"name": "Mia M."})
    assert renamed["members"][2]["name"] == "Mia M."
    ben.patch(path + team.spots["Ben"], {"name": "Benjamin"})
    assert team.member("Ben")["name"] == "Benjamin"
    record = team.owner.get(f"{team.path}/activity")["items"][0]
    assert record["actor"] == {"id": team.spots["Ben"], "name": "Ben"}
    assert record["member"] == {"id": team.spots["Ben"], "name": "Benjamin"}
    assert record["changes"] == [{"field": "name", "from": "Ben", "to": "Benjamin"}]
    answer = ben.call("PATCH", path + team.spots["Ada"], {"name": "Eve"})
    assert (answer.status, answer.code) == (403, "not_yours")
    assert ben.call("PATCH", path + world.id("MEMB"), {"name": "Eve"}).code == "not_found"
    before = world.dump()
    ben.patch(path + team.spots["Ben"], {"name": "Benjamin"})
    assert world.dump() == before


def test_an_unused_spot_disappears(team):
    group = team.owner.delete(f"{team.path}/members/{team.spots['Mia']}")
    assert [member["name"] for member in group["members"]] == ["Ada", "Ben"]
    assert team.owner.delete(f"{team.path}/members/{team.spots['Mia']}") == group
    assert team.activity() == ["group.created", "member.removed"]
    team.check_counters()


def test_a_used_spot_with_a_balance_stays(world, team):
    team.add()
    before = world.dump()
    answer = team.owner.call("DELETE", f"{team.path}/members/{team.spots['Mia']}")
    assert (answer.status, answer.code) == (409, "spot_in_use")
    assert world.dump() == before


def test_a_used_spot_without_a_balance_is_archived(world, team):
    team.add(team.payment("Ada", "Mia", 500))
    team.add(team.payment("Mia", "Ada", 500))
    group = team.owner.delete(f"{team.path}/members/{team.spots['Mia']}")
    assert group["members"][2]["archived"] is True
    before = world.dump()
    assert team.owner.delete(f"{team.path}/members/{team.spots['Mia']}") == group
    assert world.dump() == before
    answer = team.owner.call("POST", f"{team.path}/entries", team.expense())
    assert answer.status == 422


def test_an_archived_member_comes_back_with_a_balance(team):
    first = team.add(team.payment("Ada", "Mia", 500))
    team.add(team.payment("Mia", "Ada", 500))
    shares = {"mode": "shares", "values": dict.fromkeys(team.spots.values(), 3)}
    team.owner.patch(team.path, {"version": 1, "defaultSplit": shares})
    team.owner.delete(f"{team.path}/members/{team.spots['Mia']}")
    assert team.spots["Mia"] not in team.read()["defaultSplit"]["values"]
    version = team.read()["version"]
    team.owner.delete(f"{team.path}/entries/{first['id']}", version=1)
    group = team.read()
    assert team.member("Mia")["archived"] is False
    assert group["version"] == version + 1
    assert group["defaultSplit"]["values"][team.spots["Mia"]] == 1
    team.check_counters()


def test_leaving_without_a_trace(world, team):
    ben = team.join("Ben")
    leave(ben, team, "Ben")
    assert ben.get("/home")["groups"] == []
    assert team.spots["Ben"] not in str(team.read()["members"])
    assert team.activity()[-1] == "member.left"
    assert not world.items(f"USER#{ben.user} GROUP#")


def test_leaving_with_debts_keeps_the_name(team):
    ben = team.join("Ben")
    team.add()
    leave(ben, team, "Ben")
    spot = team.member("Ben")
    assert (spot["name"], spot["account"], spot["archived"], spot["emoji"]) == ("Ben", False, False, None)
    assert spot["balance"] == -1000
    assert team.owner.get(f"{team.path}/activity")["items"][0]["actor"] == {"id": team.spots["Ben"], "name": "Ben"}


def test_leaving_with_everything_paid_archives(team):
    ben = team.join("Ben")
    team.add(team.payment("Ben", "Ada", 700))
    team.add(team.payment("Ada", "Ben", 700))
    leave(ben, team, "Ben")
    spot = team.member("Ben")
    assert (spot["account"], spot["archived"], spot["used"]) == (False, True, True)


def test_the_owner_can_remove_accounts(team):
    ben = team.join("Ben")
    team.add()
    group = team.owner.delete(f"{team.path}/members/{team.spots['Ben']}")
    assert group["members"][1]["account"] is False
    assert ben.call("GET", team.path).code == "not_found"
    record = team.owner.get(f"{team.path}/activity")["items"][0]
    assert (record["type"], record["actor"]["name"], record["member"]["name"]) == ("member.removed", "Ada", "Ben")


def test_whoever_was_removed_cannot_come_back_with_the_old_link(world, team):
    ben, mia = team.join("Ben"), team.join("Mia")
    path = f"{team.path}/members/"

    def code():
        return team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]

    old = code()
    mia.delete(path + team.spots["Mia"], 204)
    team.owner.delete(path + team.owner.post(path[:-1], {"id": world.id("MEMB"), "name": "X"})["members"][-1]["id"])
    assert code() == old
    team.owner.delete(path + team.spots["Ben"])
    assert world.items("INVITE#") == []
    new = {"new": {"id": world.id("MEMB"), "name": "Ben"}}
    assert ben.call("POST", f"/invites/{old}/join", new).code == "invite_invalid"
    assert code() != old
    ben.post(f"/invites/{code()}/join", new, 200)


def test_removing_an_account_without_a_link(world, team):
    ben = team.join("Ben")
    other = world.group(team.owner)
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    spot = world.id("MEMB")
    other.owner.post(f"{other.path}/members", {"id": spot, "name": "Ben", "known": known})
    other.owner.delete(f"{other.path}/members/{spot}")
    assert ben.call("GET", other.path).code == "not_found"


@pytest.mark.parametrize("name", ["Mia", "Ben"])
def test_whoever_a_rule_names_is_archived(world, team, name):
    team.join("Ben")
    rule = future_rule(team, "Ada", f"Ada {name}")
    path = f"{team.path}/members/{team.spots[name]}"
    team.owner.delete(path)
    spot = team.member(name)
    assert (spot["archived"], spot["used"], spot["account"]) == (True, False, False)
    before = world.dump()
    team.owner.delete(path)
    assert world.dump() == before
    team.owner.delete(f"{team.path}/rules/{rule['id']}", version=1)
    team.owner.delete(path)
    assert team.spots[name] not in str(team.read()["members"])


def test_claiming_takes_the_rules_along(world, team):
    ben = world.person("Ben")
    team.spots["New"] = world.id("MEMB")
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    ben.post(f"/invites/{code}/join", {"new": {"id": team.spots["New"], "name": "Ben"}}, 200)
    rule = future_rule(team, "New", "Ada New")
    other = future_rule(team, "Ada", "Ada Mia")
    ben.post(f"{team.path}/members/{team.spots['Ben']}/claim", status=200)
    rules = {each["id"]: each for each in ben.get(f"{team.path}/rules")["items"]}
    template = rules[rule["id"]]["template"]
    assert template["payers"] == {team.spots["Ben"]: 3000}
    assert template["split"]["members"] == [team.spots["Ada"], team.spots["Ben"]]
    assert rules[rule["id"]]["version"] == 2
    assert rules[other["id"]] == {**other, "version": 1, "next": "2026-07-01", "status": "active", "reason": None}
    world.pass_days(20)
    del team.spots["New"]
    assert team.balances() == {"Ada": 0, "Ben": 1500, "Mia": -1500}


def test_a_rule_that_names_both_spots(world, team):
    ben = team.join("Ben")
    future_rule(team, "Ada", "Ben Mia")
    before = world.dump()
    answer = ben.call("POST", f"{team.path}/members/{team.spots['Mia']}/claim")
    assert (answer.status, answer.code) == (409, "spot_in_use")
    assert world.dump() == before


def test_when_the_owner_leaves_the_longest_member_takes_over(world, team):
    mia = team.join("Mia")
    world.pass_days(1)
    team.join("Ben")
    team.add()
    leave(team.owner, team, "Ada")
    group = team.read(mia)
    assert [(m["name"], m["owner"]) for m in group["members"]] == [("Ada", False), ("Ben", False), ("Mia", True)]


def test_when_the_last_one_leaves_the_group_goes_too(world, team):
    team.add()
    leave(team.owner, team, "Ada")
    home = team.owner.get("/home")
    assert (home["groups"], home["deletedGroups"]) == ([], [])
    assert team.owner.call("POST", f"{team.path}/restore").code == "not_found"
    assert world.items(f"GROUP#{team.id}")


def test_that_is_me(world, team):
    team.add()
    code = team.owner.post(f"{team.path}/invite", {"reset": False}, 200)["code"]
    ben = world.person("Ben", emoji="🐻", color="lime")
    new = world.id("MEMB")
    ben.post(f"/invites/{code}/join", {"new": {"id": new, "name": "Benjamin"}}, 200)
    ben.patch(f"{team.path}/me", {"pinned": True}, 204)
    group = ben.post(f"{team.path}/members/{team.spots['Ben']}/claim", status=200)
    assert group["me"] == team.spots["Ben"]
    assert new not in str(group["members"])
    mine = group["members"][1]
    assert (mine["name"], mine["emoji"], mine["color"], mine["account"]) == ("Ben", "🐻", "lime", True)
    assert group["pinned"] is True
    assert ben.get(team.path)["group"] == group
    before = world.dump()
    assert ben.post(f"{team.path}/members/{team.spots['Ben']}/claim", status=200) == group
    assert world.dump() == before


def test_the_owner_can_claim_too(team):
    path = f"{team.path}/members/{team.spots['Ben']}/claim"
    group = team.owner.post(path, status=200)
    assert [(member["name"], member["owner"]) for member in group["members"]] == [("Ben", True), ("Mia", False)]
    team.owner.delete(team.path, 204, version=group["version"])


def test_what_cannot_be_claimed(world, team):
    ben = team.join("Ben")
    path = f"{team.path}/members/"
    answer = ben.call("POST", f"{path}{team.spots['Ada']}/claim")
    assert (answer.status, answer.code) == (409, "spot_taken")
    assert ben.call("POST", f"{path}{world.id('MEMB')}/claim").code == "not_found"
    team.add(team.expense(people="Ada Ben"))
    answer = ben.call("POST", f"{path}{team.spots['Mia']}/claim")
    assert (answer.status, answer.code) == (409, "spot_in_use")


def test_an_archived_spot_can_be_claimed(world, team):
    team.add(team.payment("Ada", "Mia", 500))
    team.add(team.payment("Mia", "Ada", 500))
    team.owner.delete(f"{team.path}/members/{team.spots['Mia']}")
    team.join("Mia")
    assert (team.member("Mia")["archived"], team.member("Mia")["account"]) == (False, True)
    assert world.account("Mia").get("/home")["groups"][0]["id"] == team.id


@pytest.mark.parametrize("change", ["add", "remove"])
def test_percent_becomes_equal_when_people_change(world, team, change):
    split = {"mode": "percent", "values": dict(zip(team.spots.values(), (5000, 2500, 2500), strict=True))}
    team.owner.patch(team.path, {"version": 1, "defaultSplit": split})
    if change == "add":
        team.owner.post(f"{team.path}/members", {"id": world.id("MEMB"), "name": "Jonas"})
    else:
        team.owner.delete(f"{team.path}/members/{team.spots['Mia']}")
    assert team.read()["defaultSplit"] == {"mode": "equal"}


def test_at_most_a_hundred_spots(world, team):
    settings = world.stored(store.header_key(team.id))["data"]
    for k in range(97):
        spot = members.open_spot(world.id("MEMB"), f"Person {k}")
        settings["members"][world.id("MEMB")] = {**spot, "archived": True}
    store.transact([store.update_item(store.header_key(team.id), {"data": settings}, 1)])
    answer = team.owner.call("POST", f"{team.path}/members", {"id": world.id("MEMB"), "name": "New"})
    assert answer.body["error"]["fields"] == [{"path": "", "code": "members"}]
    team.owner.delete(f"{team.path}/members/{team.spots['Mia']}")
    team.owner.post(f"{team.path}/members", {"id": world.id("MEMB"), "name": "New"})
