"""Recurring expenses: when they appear, and what stops them."""
# ruff: noqa: PLR2004

import logging

import pytest
from fairbuddy_api import clock, store


@pytest.fixture
def rent(team):
    """Return a function that makes a rule for the group, due since today."""

    def make(start="2026-06-15", people="", **changes):
        return team.rule(people=people, start=start, **changes)

    return make


def update(rule, version, **changes):
    kept = {key: rule[key] for key in ("every", "start", "end", "template")}
    return {**kept, "status": "active", "version": version, **changes}


def days(team):
    return [entry["date"] for entry in team.owner.get(f"{team.path}/entries", limit=200)["items"]]


def read_rule(team):
    (rule,) = team.owner.get(f"{team.path}/rules")["items"]
    return rule


def test_what_is_due_is_created_at_once(world, team, rent):
    rule = rent("2026-04-30")
    result = team.owner.post(f"{team.path}/rules", rule)
    assert result["rule"] == {**rule, "version": 1, "next": "2026-06-30", "status": "active", "reason": None}
    assert days(team) == ["2026-05-30", "2026-04-30"]
    assert (result["group"]["entryCount"], result["group"]["ruleCount"]) == (2, 1)
    assert team.balances() == {"Ada": 4000, "Ben": -2000, "Mia": -2000}
    entry = team.owner.get(f"{team.path}/entries")["items"][0]
    made_by = {"id": team.spots["Ada"], "name": "Ada"}
    assert (entry["ruleId"], entry["createdBy"], entry["confirmed"]) == (rule["id"], made_by, None)
    assert (entry["title"], entry["kind"], entry["rate"], entry["baseAmount"]) == ("Rent", "expense", None, 3000)
    assert team.activity() == ["group.created", "rule.created", "entry.created", "entry.created"]
    assert team.last_record()["actor"] == made_by
    assert team.read()["unread"] == 0
    before = world.dump()
    assert team.owner.post(f"{team.path}/rules", rule, 200) == {**result, "group": team.read()}
    assert world.dump() == before
    team.check_counters()


@pytest.mark.parametrize("path", ["/home", "group"])
def test_whoever_looks_next_creates_what_is_due(world, team, rent, path):
    ben = team.join("Ben")
    team.owner.post(f"{team.path}/rules", rent("2026-07-01"))
    ben.get("/home")
    assert days(team) == []
    world.pass_days(15.5)
    seen = ben.get("/home")["groups"][0] if path == "/home" else ben.get(team.path)["group"]
    assert (seen["entryCount"], seen["members"][1]["balance"]) == (1, -1000)
    assert days(team) == ["2026-07-01"]
    assert team.owner.get(f"{team.path}/entries")["items"][0]["createdBy"] is None
    assert (team.last_record()["type"], team.last_record()["actor"]) == ("entry.created", None)
    assert ben.get(team.path)["group"]["unread"] == 2
    before = world.dump()
    ben.get("/home")
    ben.get(team.path)
    assert world.dump() == before
    team.check_counters()


def test_a_group_that_i_never_opened_does_not_slow_down_my_start_page(world, team, rent):
    """Whoever put me into it could give it a lot to create."""
    ben = team.join("Ben")
    other = world.group(team.owner)
    template = {**rent()["template"], "payers": {other.spots["Ada"]: 3000}}
    template["split"] = {"mode": "equal", "members": [other.spots["Ada"]]}
    other.owner.post(f"{other.path}/rules", rent("2026-07-01", template=template))
    known = {"groupId": team.id, "memberId": team.spots["Ben"]}
    other.owner.post(f"{other.path}/members", {"id": world.id("MEMB"), "name": "Ben", "known": known})
    world.pass_days(20)
    before = world.dump()
    assert [group["entryCount"] for group in ben.get("/home")["groups"]] == [0, 0]
    assert world.dump() == before
    assert ben.get(other.path)["group"]["entryCount"] == 1


def test_at_most_twenty_four_per_request(world, team, rent):
    other = world.group(team.owner)
    team.owner.post(f"{team.path}/rules", rent("2026-07-01", every="week"))
    template = {**rent()["template"], "payers": {other.spots["Ada"]: 3000}}
    template["split"] = {"mode": "equal", "members": [other.spots["Ada"]]}
    other.owner.post(f"{other.path}/rules", rent("2026-07-01", every="week", template=template))
    world.pass_days(16 + 7 * 12)
    counts = [sorted(group["entryCount"] for group in team.owner.get("/home")["groups"]) for _ in range(3)]
    assert counts == [[11, 13], [13, 13], [13, 13]]
    team.check_counters()


def test_after_the_end_nothing_more_comes(world, team, rent):
    team.owner.post(f"{team.path}/rules", rent("2026-06-01", every="week", end="2026-06-24"))
    world.pass_days(60)
    assert team.read()["entryCount"] == 4
    assert days(team) == ["2026-06-22", "2026-06-15", "2026-06-08", "2026-06-01"]
    rule = read_rule(team)
    assert (rule["status"], rule["next"]) == ("ended", None)


def test_the_first_day_can_be_tomorrow(team, rent):
    """Where the person lives the day may have begun already."""
    result = team.owner.post(f"{team.path}/rules", rent("2026-06-16"))
    assert result["rule"]["next"] == "2026-07-16"
    assert days(team) == ["2026-06-16"]
    result = team.owner.post(f"{team.path}/rules", rent("2026-06-17"))
    assert result["rule"]["next"] == "2026-06-17"


def test_start_from_a_later_day(team, rent):
    rule = rent("2026-01-31")
    result = team.owner.post(f"{team.path}/rules", {**rule, "from": "2026-04-01"})
    assert days(team) == ["2026-05-31", "2026-04-30"]
    assert result["rule"]["next"] == "2026-06-30"


def test_lost_answers_create_nothing_twice(world, team, rent):
    rule = rent("2026-06-01")
    team.owner.post(f"{team.path}/rules", rule)
    (entry,) = team.owner.get(f"{team.path}/entries")["items"]
    team.owner.delete(f"{team.path}/entries/{entry['id']}", version=1)
    team.owner.put(f"{team.path}/rules/{rule['id']}", update(rule, 1, every="week"))
    team.owner.put(f"{team.path}/rules/{rule['id']}", update(rule, 2))
    world.pass_days(1)
    team.owner.get("/home")
    assert "2026-06-01" not in days(team)
    team.check_counters()


def test_a_rule_that_comes_back_repeats_nothing(team, rent):
    rule = rent("2026-06-01")
    team.owner.post(f"{team.path}/rules", rule)
    team.owner.delete(f"{team.path}/rules/{rule['id']}", version=1)
    result = team.owner.post(f"{team.path}/rules", rule)
    assert (result["rule"]["next"], result["group"]["entryCount"]) == ("2026-07-01", 1)
    assert team.activity().count("entry.created") == 1
    team.check_counters()


def test_pause_and_resume_without_filling_the_gap(world, team, rent):
    rule = rent("2026-06-01")
    path = f"{team.path}/rules/{rule['id']}"
    team.owner.post(f"{team.path}/rules", rule)
    result = team.owner.put(path, update(rule, 1, status="paused"))
    assert (result["rule"]["status"], result["rule"]["version"]) == ("paused", 2)
    world.pass_days(70)
    team.owner.get("/home")
    assert days(team) == ["2026-06-01"]
    result = team.owner.put(path, update(rule, 2))
    assert (result["rule"]["status"], result["rule"]["next"]) == ("active", "2026-09-01")
    assert days(team) == ["2026-06-01"]
    assert team.activity()[-2:] == ["rule.updated", "rule.updated"]


def test_a_change_counts_from_the_next_one_on(team, rent):
    rule = rent("2026-06-01")
    team.owner.post(f"{team.path}/rules", rule)
    template = {**rule["template"], "title": "New rent", "amount": 6000, "payers": {team.spots["Ada"]: 6000}}
    result = team.owner.put(f"{team.path}/rules/{rule['id']}", update(rule, 1, template=template))
    assert result["rule"]["template"] == template
    assert result["rule"]["next"] == "2026-07-01"
    assert team.balances()["Ada"] == 2000


def test_changes_of_the_schedule(team, rent):
    rule = rent("2026-06-01")
    path = f"{team.path}/rules/{rule['id']}"
    team.owner.post(f"{team.path}/rules", rule)
    changed = team.owner.put(path, update(rule, 1, every="week"))
    assert changed["rule"]["next"] == "2026-06-22"
    # Days that are over stay as they were.
    assert days(team) == ["2026-06-15", "2026-06-01"]
    ended = team.owner.put(path, update(rule, 2, every="week", end="2026-06-20"))["rule"]
    assert (ended["status"], ended["next"]) == ("ended", None)
    again = team.owner.put(path, update(rule, 3, every="week", end="2026-06-29"))["rule"]
    assert (again["status"], again["next"]) == ("active", "2026-06-22")


def test_a_rule_that_never_ran_creates_no_more_than_a_year(team, rent):
    rule = rent("2027-01-01")
    team.owner.post(f"{team.path}/rules", rule)
    result = team.owner.put(f"{team.path}/rules/{rule['id']}", update(rule, 1, start="2020-01-01"))
    assert (days(team)[-1], days(team)[0], len(days(team))) == ("2025-07-01", "2026-06-01", 12)
    assert result["rule"]["next"] == "2026-07-01"


@pytest.mark.parametrize(
    ("begin", "start", "following"),
    [
        (None, "2026-07-01", ("2026-07-01", "2026-06-20")),
        (None, "2026-08-01", ("2026-08-01", "2026-06-20")),
        ("2026-09-20", "2026-07-01", ("2026-10-01", "2026-09-20")),
        ("2026-09-20", "2026-11-01", ("2026-11-01", "2026-09-20")),
    ],
)
def test_the_first_day_moves(team, rent, begin, start, following):
    """A day from which on a rule creates something stays only when somebody has set it apart."""
    rule = rent("2026-07-14")
    path = f"{team.path}/rules/{rule['id']}"
    team.owner.post(f"{team.path}/rules", {**rule, "from": begin} if begin else rule)
    for version, day in enumerate((start, "2026-06-20"), 1):
        result = team.owner.put(path, update(rule, version, start=day))
        assert result["rule"]["next"] == following[version - 1]
    assert days(team) == []


def test_an_ended_rule_goes_on_without_filling_the_gap(world, team, rent):
    rule = rent("2026-03-01", end="2026-04-01")
    path = f"{team.path}/rules/{rule['id']}"
    assert team.owner.post(f"{team.path}/rules", rule)["rule"]["status"] == "ended"
    result = team.owner.put(path, update(rule, 1, end=None))["rule"]
    assert (result["status"], result["next"]) == ("active", "2026-07-01")
    assert days(team) == ["2026-04-01", "2026-03-01"]
    world.pass_days(16)
    assert team.read()["entryCount"] == 3


def test_a_rule_that_names_somebody_who_is_gone(world, team, rent):
    """Spots that a rule names stay, but there are rules from before that."""
    jonas = world.id("MEMB")
    good = rent("2026-07-01")
    team.owner.post(f"{team.path}/rules", good)
    key = store.rule_key(team.id, good["id"])
    data = world.stored(key)["data"]
    members = [*good["template"]["split"]["members"], jonas]
    broken = {**data["template"], "split": {"mode": "equal", "members": members}}
    store.transact([store.update_item(key, {"data": {**data, "template": broken}})])
    assert read_rule(team)["template"] == good["template"]
    path = f"{team.path}/rules/{good['id']}"
    assert team.owner.call("PUT", path, update(good, 9, status="paused")).body["error"]["current"] == read_rule(team)
    assert team.owner.call("DELETE", path, version=9).body["error"]["current"] == read_rule(team)
    paused = team.owner.put(path, update(good, 1, status="paused"))["rule"]
    assert (paused["status"], paused["template"]) == ("paused", good["template"])
    assert jonas not in str(world.stored(key))

    alone = {**data["template"], "payers": {jonas: 3000}}
    store.transact([store.update_item(key, {"data": {**data, "template": alone}})])
    assert read_rule(team)["template"] == alone
    paused = team.owner.put(path, update({**good, "template": alone}, 2, status="paused"))["rule"]
    assert (paused["status"], paused["template"]) == ("paused", alone)


def test_a_pause_counts_as_work_too(world, team, rent, monkeypatch):
    other = world.group(team.owner, "Ben")
    for group in (team, other):
        members = {"mode": "equal", "members": [group.spots["Ada"]]}
        template = {**rent()["template"], "payers": {group.spots["Ben"]: 3000}, "split": members}
        group.owner.post(f"{group.path}/rules", rent("2026-07-01", template=template))
        group.owner.delete(f"{group.path}/members/{group.spots['Ben']}")
    world.pass_days(20)
    monkeypatch.setattr("fairbuddy_api.rules.MOST_AT_ONCE", 1)
    for paused in (1, 2):
        team.owner.get("/home")
        rules = [store.get(store.rule_key(group.id, read_rule(group)["id"])) for group in (team, other)]
        assert [rule and rule["data"]["status"] for rule in rules].count("paused") == paused


def test_the_start_page_stops_when_it_has_created_enough(world, team, rent, monkeypatch):
    team.owner.post(f"{team.path}/rules", rent("2026-06-16", every="week"))
    for _ in range(3):
        other = world.group(team.owner)
        mine = other.spots["Ada"]
        split = {"mode": "equal", "members": [mine]}
        template = {**rent()["template"], "payers": {mine: 3000}, "split": split}
        other.owner.post(f"{other.path}/rules", rent("2026-06-17", every="week", template=template))
    world.pass_days(7 * 40)
    read, asked = store.of_group, []
    monkeypatch.setattr(store, "of_group", lambda *args, **options: asked.append(args) or read(*args, **options))
    groups = team.owner.get("/home")["groups"]
    assert len(asked) == 1
    assert sum(group["entryCount"] for group in groups) == 25


def test_a_change_of_nothing(world, team, rent):
    rule = rent("2027-01-01")
    team.owner.post(f"{team.path}/rules", rule)
    before = world.dump()
    result = team.owner.put(f"{team.path}/rules/{rule['id']}", update(rule, 9))
    assert result["rule"]["version"] == 1
    assert world.dump() == before


def test_old_versions(world, team, rent):
    rule = rent("2027-01-01")
    path = f"{team.path}/rules/{rule['id']}"
    team.owner.post(f"{team.path}/rules", rule)
    team.owner.put(path, update(rule, 1, every="week"))
    before = world.dump()
    for answer in (team.owner.call("PUT", path, update(rule, 1)), team.owner.call("DELETE", path, version=1)):
        assert (answer.status, answer.code) == (409, "version_conflict")
        assert answer.body["error"]["current"] == read_rule(team)
    assert world.dump() == before


def test_delete(world, team, rent):
    rule = rent("2026-06-01")
    path = f"{team.path}/rules/{rule['id']}"
    team.owner.post(f"{team.path}/rules", rule)
    group = team.owner.delete(path, version=1)
    assert (group["ruleCount"], group["entryCount"]) == (0, 1)
    assert team.owner.get(f"{team.path}/rules") == {"items": []}
    assert team.owner.delete(path, version=1) == group
    assert team.owner.call("PUT", path, update(rule, 1)).code == "not_found"
    world.pass_days(100)
    team.owner.get("/home")
    assert len(days(team)) == 1


def test_people_who_left_are_left_out(world, team, rent):
    team.owner.post(f"{team.path}/rules", rent("2026-07-01"))
    team.owner.delete(f"{team.path}/members/{team.spots['Mia']}")
    world.pass_days(20)
    team.owner.get("/home")
    (entry,) = team.owner.get(f"{team.path}/entries")["items"]
    assert entry["shares"] == {team.spots["Ada"]: 1500, team.spots["Ben"]: 1500}


@pytest.mark.parametrize(
    ("gone", "reason"),
    [("Ben", "payer_left"), ("Mia", "nobody_left")],
)
def test_when_too_many_left_the_rule_pauses(world, team, rent, gone, reason):
    rule = rent("2026-07-01", people="Mia", payer="Ben")
    team.owner.post(f"{team.path}/rules", rule)
    team.owner.delete(f"{team.path}/members/{team.spots[gone]}")
    world.pass_days(20)
    group = team.read()
    paused = read_rule(team)
    assert (paused["status"], paused["reason"], group["entryCount"]) == ("paused", reason, 0)
    record = team.owner.get(f"{team.path}/activity")["items"][0]
    assert (record["type"], record["actor"], record["rule"]["title"]) == ("rule.paused", None, "Rent")
    before = world.dump()
    team.read()
    assert world.dump() == before
    template = {**rule["template"], "payers": {team.spots["Ada"]: 3000}}
    template["split"] = {"mode": "equal", "members": [team.spots["Ada"]]}
    result = team.owner.put(f"{team.path}/rules/{rule['id']}", update(rule, paused["version"], template=template))
    assert (result["rule"]["status"], result["rule"]["reason"]) == ("active", None)


@pytest.mark.parametrize(
    ("changes", "fields"),
    [
        ({"every": "day"}, {"every": "format"}),
        ({"start": "2025-06-13"}, {"from": "range"}),
        ({"start": "x"}, {"start": "format"}),
        ({"end": "2026-06-14"}, {"end": "range"}),
        ({"template": None}, {"template": "type"}),
        ({"extra": 1}, {"extra": "unknown_field"}),
    ],
)
def test_invalid_rules(world, team, rent, changes, fields):
    before = world.dump()
    assert team.owner.call("POST", f"{team.path}/rules", rent(**changes)).fields == fields
    assert world.dump() == before


def test_invalid_templates(world, team, rent):
    template = rent()["template"]
    for changes, path, code in (
        ({"amount": 0}, "template.amount", "range"),
        ({"payers": {team.spots["Ada"]: 1}}, "template.payers", "payer_sum"),
        ({"title": "x" * 81}, "template.title", "length"),
        ({"split": {"mode": "equal", "members": [world.id("MEMB")]}}, "template.split.members", "unknown_member"),
    ):
        answer = team.owner.call("POST", f"{team.path}/rules", rent(template={**template, **changes}))
        assert (answer.status, answer.fields.get(path)) == (422, code)
        assert not [field for field in answer.fields if "baseAmount" in field]


def test_at_most_fifty_rules(world, team, rent):
    known = rent("2027-01-01")
    team.owner.post(f"{team.path}/rules", known)
    item = world.stored(store.rule_key(team.id, known["id"]))
    copies = [{**item, "sk": f"RULE#{world.id('RENT')}"} for _ in range(49)]
    store.transact([store.add_item(copy) for copy in copies])
    answer = team.owner.call("POST", f"{team.path}/rules", rent("2027-01-01"))
    assert answer.body["error"]["fields"] == [{"path": "", "code": "rules"}]
    assert team.owner.call("POST", f"{team.path}/rules", known).status == 200


def test_a_full_group_gets_no_more(world, team, rent, monkeypatch):
    team.owner.post(f"{team.path}/rules", rent("2026-07-01"))
    store.transact([store.update_item(store.header_key(team.id), {}, add={"entries": 4999})])
    world.pass_days(50)
    assert team.read()["entryCount"] == 5000
    # What is due stays due, so whoever looks must not read all rules again and again.
    read, asked = store.of_group, []
    monkeypatch.setattr(store, "of_group", lambda *args, **options: asked.append(args) or read(*args, **options))
    assert team.owner.get("/home")["groups"][0]["entryCount"] == 5000
    assert asked == []


def test_a_failure_does_not_spoil_the_read(world, team, rent, monkeypatch, caplog):
    team.owner.post(f"{team.path}/rules", rent("2026-07-01"))
    world.pass_days(20)
    monkeypatch.setattr("fairbuddy_api.entries.add", None)
    with caplog.at_level(logging.ERROR):
        assert team.read()["entryCount"] == 0
    assert "recurring_failed" in caplog.text
    assert clock.today().isoformat() == "2026-07-05"


def test_rivals_create_once(world, team, rent):
    ben = team.join("Ben")
    team.owner.post(f"{team.path}/rules", rent("2026-06-20", every="week"))
    world.pass_days(20)
    world.meanwhile(lambda: ben.get(team.path))
    assert team.read()["entryCount"] == 3
    assert days(team) == ["2026-07-04", "2026-06-27", "2026-06-20"]
    team.check_counters()
