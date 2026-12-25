"""Links that let people in."""
# ruff: noqa: PLR2004

import pytest


def invite(person, team, *, reset=False):
    return person.post(f"{team.path}/invite", {"reset": reset}, 200)


def test_everybody_gets_the_same_code_until_it_expires(world, team):
    ben = team.join("Ben")
    first = invite(ben, team)
    assert len(first["code"]) == 22
    assert first["expiresAt"] == "2026-07-15T12:00:00Z"
    before = world.dump()
    assert invite(team.owner, team) == first
    assert world.dump() == before
    world.pass_days(29.99)
    assert invite(ben, team) == first
    world.pass_days(0.01)
    assert world.account("Eve").call("GET", f"/invites/{first['code']}").code == "invite_invalid"
    second = invite(ben, team)
    assert second["code"] != first["code"]
    assert world.items("INVITE#") == [f"INVITE#{second['code']} META"]


def test_a_reset_code_lets_nobody_in(world, team):
    old = invite(team.owner, team)["code"]
    new = invite(team.owner, team, reset=True)["code"]
    eve = world.person("Eve")
    assert eve.call("POST", f"/invites/{old}/join", {"claim": team.spots["Ben"]}).code == "invite_invalid"
    eve.post(f"/invites/{new}/join", {"claim": team.spots["Ben"]}, 200)


def test_who_invited(world, team):
    ben = team.join("Ben")
    invite(ben, team, reset=False)
    code = invite(team.owner, team, reset=True)["code"]
    nobody = type(ben)(None)
    shown = {"name": "Lisbon", "emoji": "🏖️", "color": "coral", "invitedBy": "Ada"}
    assert nobody.get(f"/public/invites/{code}") == shown
    world.pass_days(31)
    code = invite(ben, team)["code"]
    assert nobody.get(f"/public/invites/{code}")["invitedBy"] == "Ben"
    ben.delete(f"{team.path}/members/{team.spots['Ben']}", 204)
    assert nobody.get(f"/public/invites/{code}")["invitedBy"] == "Ada"


@pytest.mark.parametrize("code", ["x", "x" * 22, "x" * 23, "%00", "ä" * 22])
def test_codes_that_do_not_exist(team, code):
    for path in (f"/public/invites/{code}", f"/invites/{code}"):
        answer = team.owner.call("GET", path)
        assert (answer.status, answer.code) == (404, "invite_invalid")
    answer = team.owner.call("POST", f"/invites/{code}/join", {"claim": team.spots["Ben"]})
    assert (answer.status, answer.code) == (404, "invite_invalid")


def test_the_code_of_a_deleted_group(team):
    code = invite(team.owner, team)["code"]
    team.owner.delete(team.path, 204, version=team.read()["version"])
    for path in (f"/public/invites/{code}", f"/invites/{code}"):
        assert team.owner.call("GET", path).code == "invite_invalid"


def test_what_an_invited_person_sees(world, team):
    team.join("Ben")
    team.add(team.payment("Ada", "Mia", 500))
    team.add(team.payment("Mia", "Ada", 500))
    team.owner.delete(f"{team.path}/members/{team.spots['Mia']}")
    code = invite(team.owner, team)["code"]
    eve = world.person("Eve")
    details = eve.get(f"/invites/{code}")
    assert details["memberCount"] == 2
    assert details["spots"] == [{"id": team.spots["Mia"], "name": "Mia"}]
    assert details["joinedGroupId"] is None
    assert team.owner.get(f"/invites/{code}")["joinedGroupId"] == team.id


def test_join_as_somebody_new(world, team):
    code = invite(team.owner, team)["code"]
    eve = world.person("Eve", emoji="🐙", color="lilac")
    team.add()
    new = {"id": world.id("MEMB"), "name": "Eva"}
    result = eve.post(f"/invites/{code}/join", {"new": new}, 200)
    assert result == {"groupId": team.id, "memberId": new["id"]}
    group = team.read(eve)
    mine = group["members"][-1]
    assert (mine["name"], mine["emoji"], mine["color"], mine["account"]) == ("Eva", "🐙", "lilac", True)
    assert (group["me"], group["unread"]) == (new["id"], 0)
    record = team.owner.get(f"{team.path}/activity")["items"][0]
    assert (record["type"], record["actor"], record["member"]) == ("member.joined", new, new)
    before = world.dump()
    again = {"claim": team.spots["Ben"]}
    assert eve.post(f"/invites/{code}/join", again, 200) == result
    assert world.dump() == before


def test_a_claimed_spot_keeps_its_name(world, team):
    team.add()
    code = invite(team.owner, team)["code"]
    eve = world.person("Eve")
    eve.post(f"/invites/{code}/join", {"claim": team.spots["Ben"]}, 200)
    spot = team.member("Ben")
    assert (spot["name"], spot["emoji"], spot["account"], spot["balance"]) == ("Ben", "🦊", True, -1000)


def test_who_cannot_join(world, team):
    code = invite(team.owner, team)["code"]
    path = f"/invites/{code}/join"
    before = world.dump()
    answer = world.account("Eve").call("POST", path, {"claim": team.spots["Ben"]})
    assert (answer.status, answer.code) == (409, "profile_required")
    assert world.dump() == before
    eve = world.person("Eve")
    assert eve.call("POST", path, {"claim": team.spots["Ada"]}).code == "spot_taken"
    assert eve.call("POST", path, {"claim": world.id("MEMB")}).code == "not_found"
    assert eve.call("POST", path, {"new": {"id": team.spots["Ben"], "name": "Eve"}}).code == "id_taken"
    for body in ({}, {"claim": team.spots["Ben"], "new": {"id": world.id("MEMB"), "name": "Eve"}}, {"claim": None}):
        assert eve.call("POST", path, body).status == 422
    assert "Eve" not in str(team.read())
