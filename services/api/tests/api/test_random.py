"""Whatever people do in whatever order, the balances equal a full computation from all entries."""
# ruff: noqa: PLR2004

import random

from fairbuddy_api import entries, store
from hypothesis import given, settings
from hypothesis import strategies as st

NAMES = ("Ada", "Ben", "Mia", "Jonas")
KINDS = ("expense", "expense", "refund", "payment", "import")
CHANGES = ("update", "delete", "restore", "leave", "leave", "join", "purge", "confirm", "confirm")
STEPS = st.lists(st.sampled_from((*KINDS, *CHANGES)), min_size=4, max_size=14)


class Story:
    """People who do things at random. Every request may be refused, but none may fail."""

    def __init__(self, world, seed):
        self.world, self.random = world, random.Random(seed)  # noqa: S311
        self.team = world.group(world.person("Ada"), "Ben", "Mia", "Jonas")
        self.people = [self.team.owner]
        self.sent = {}

    def entry(self, kind):
        pick = self.random
        amount = pick.randint(1, 10_000)
        names = pick.sample(NAMES, pick.randint(1, 4))
        ids = [self.team.spots[name] for name in names]
        if kind == "payment":
            payer, to = pick.sample(NAMES, 2)
            return self.team.payment(payer, to, amount)
        cut = pick.randint(0, amount)
        payers = {self.team.spots["Ada"]: cut, self.team.spots["Ben"]: amount - cut}
        half = amount // 2
        split = pick.choice(
            [
                {"mode": "equal", "members": ids},
                {"mode": "shares", "values": {i: pick.randint(1, 9) for i in ids}},
                {"mode": "exact", "values": {ids[0]: amount}},
                {
                    "mode": "percent",
                    "values": {i: 10_000 // len(ids) for i in ids} if len(ids) != 3 else {ids[0]: 10_000},
                },
                {"mode": "items", "members": ids, "items": [{"name": "", "price": half, "units": {ids[0]: 2}}]},
            ],
        )
        foreign = {"currency": "JPY", "amount": 777, "rate": None, "payers": {ids[0]: 777}, "baseAmount": amount}
        payers = {i: paid for i, paid in payers.items() if paid}
        entry = self.team.expense(amount, kind=kind, payers=payers, split=split)
        return {**entry, **foreign} if split["mode"] in {"equal", "shares"} and pick.random() < 0.3 else entry

    def write(self, step):
        """Do one thing and return the answer, if there is one."""
        who, team = self.random.choice(self.people), self.team
        if step in {"expense", "refund", "payment"}:
            entry = self.entry(step)
            self.sent[entry["id"]] = entry
            return who.call("POST", f"{team.path}/entries", entry)
        if step == "import":
            batch = [self.entry("expense") for _ in range(3)]
            self.sent |= {entry["id"]: entry for entry in batch}
            return who.call("POST", f"{team.path}/entries/batch", {"entries": batch})
        if step == "join":
            name = self.random.choice(NAMES)
            person = self.world.person(name)
            code = who.call("POST", f"{team.path}/invite", {"reset": False}).body["code"]
            answer = person.call("POST", f"/invites/{code}/join", {"claim": team.spots[name]})
            if answer.status == 200 and person not in self.people:
                self.people.append(person)
            return answer
        if step == "leave":
            return self.leave(who)
        if step == "purge":
            self.world.pass_days(16)
            assert self.world.run({"job": "sweep"})["failed"] == 0
            return None
        return self.change(step, who)

    def leave(self, who):
        member = self.team.spots[self.random.choice(NAMES)]
        me = who.get(self.team.path)["group"]["me"]
        if member == me and len(self.people) == 1:
            return None
        answer = who.call("DELETE", f"{self.team.path}/members/{member}")
        accounts = self.world.stored(store.header_key(self.team.id))["data"]["members"].values()
        users = {spot["user"] for spot in accounts}
        self.people = [person for person in self.people if person.user in users]
        return answer

    def change(self, step, who):
        if not self.sent:
            return None
        entry_id = self.random.choice(sorted(self.sent))
        path = f"{self.team.path}/entries/{entry_id}"
        stored = store.get(store.entry_key(self.team.id, entry_id))
        version = stored["version"] if stored else 1
        if step == "delete":
            return who.call("DELETE", path, version=version)
        if step == "confirm":
            return who.call("POST", f"{path}/confirm")
        if step == "restore":
            return who.call("POST", f"{path}/restore")
        entry = self.entry(self.random.choice(("expense", "payment")))
        del entry["id"]
        return who.call("PUT", path, {**entry, "version": version})

    def check(self):
        self.team.check_counters()
        for person in self.people:
            me = person.get(self.team.path)["group"]["me"]
            live = [item for item in store.of_group(self.team.id, "EXP") if "deletedAt" not in item]
            open_ones = [
                item for item in live if item.get("confirmed") is False and me in item["data"]["split"]["values"]
            ]
            assert self.team.read(person)["toConfirm"] == len(open_ones)
        view = self.people[0].get(self.team.path)
        left = {member["id"]: member["balance"] for member in view["group"]["members"]}
        for transfer in view["transfers"]:
            left[transfer["from"]] += transfer["amount"]
            left[transfer["to"]] -= transfer["amount"]
        assert set(left.values()) <= {0}
        for item in store.of_group(self.team.id, "EXP"):
            assert {name[4:] for name in entries.counters(item) if name.startswith("use#")} <= left.keys()


@settings(max_examples=12, deadline=None, database=None, derandomize=True)
@given(steps=STEPS, seed=st.integers(0, 2**32), rival=st.sampled_from((*CHANGES, *KINDS)), moment=st.integers(0, 13))
def test_random_histories(empty_world, steps, seed, rival, moment):
    story = Story(empty_world(), seed)
    for number, step in enumerate(steps):
        if number == moment:
            story.world.meanwhile(lambda: story.write(rival))
        answer = story.write(step)
        assert answer is None or answer.status < 500, (step, answer)
    story.check()
