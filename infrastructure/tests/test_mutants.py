import runpy
from pathlib import Path

import pytest
from cosmic_ray import work_item
from cosmic_ray.work_db import use_db
from cosmic_ray.work_item import MutationSpec, WorkerOutcome, WorkItem, WorkResult

MUTANTS = runpy.run_path(str(Path(__file__).parents[2] / "scripts/test/mutants.py"))
select, check = MUTANTS["select"], MUTANTS["check"]

CODE = """\
type Spot = int | None
def total(paid: dict[str, int] | None) -> set[str] | None:
    names: set[str] | None = (paid or {}).keys() | {"ada"}
    return names
"""
AND = "core/ReplaceBinaryOperator_BitOr_BitAnd"


@pytest.fixture
def session(tmp_path):
    path = tmp_path / "session.sqlite"

    def create(*places: tuple[str, int, int], outcomes: dict[int, WorkResult] | None = None) -> str:
        module = tmp_path / "module.py"
        module.write_text(CODE)
        with use_db(path) as db:
            for number, (operator, line, column) in enumerate(places):
                spec = MutationSpec(module, operator, number, (line, column), (line, column + 1))
                db.add_work_item(WorkItem.single(f"job{number}", spec))
            for number, result in (outcomes or {}).items():
                db.set_result(f"job{number}", result)
        return str(path)

    return create


def jobs(path: str) -> list[str]:
    with use_db(path) as db:
        return sorted(item.job_id for item in db.work_items)


def test_unions_of_types_are_no_mutants_but_real_code_is(session):
    lines = CODE.splitlines()
    alias, annotated = lines[0].index("|"), lines[1].index("|")
    path = session(
        (AND, 1, alias),
        (AND, 2, annotated),
        (AND, 2, lines[1].rindex("|")),
        (AND, 3, lines[2].index("|")),
        (AND, 3, lines[2].rindex("|")),
        ("core/NumberReplacer", 2, annotated),
    )

    select(path)

    assert jobs(path) == ["job4", "job5"]


def test_the_parts_share_the_mutants_without_the_skipped_ones(session):
    places = [("core/NumberReplacer", 3, column) for column in range(8)]
    skipped = {2: WorkResult(worker_outcome=WorkerOutcome.SKIPPED)}
    parts = []
    for part in ("1/3", "2/3", "3/3"):
        path = session(*places, outcomes=skipped)
        select(path, part)
        parts.append(jobs(path))
        Path(path).unlink()

    assert parts == [["job0", "job4", "job7"], ["job1", "job5"], ["job3", "job6"]]


@pytest.mark.parametrize("part", ["0/3", "4/3"])
def test_a_part_that_does_not_exist_is_refused(session, part):
    with pytest.raises(ValueError, match="no part"):
        select(session(), part)


def test_only_mutants_that_were_really_tested_count(session):
    tested = WorkResult(worker_outcome=WorkerOutcome.NORMAL, test_outcome=work_item.TestOutcome.KILLED)
    lost = WorkResult(worker_outcome=WorkerOutcome.ABNORMAL)
    places = [("core/NumberReplacer", 3, column) for column in range(2)]

    with pytest.raises(SystemExit, match="0 of 0"):
        check(session())
    with pytest.raises(SystemExit, match="1 of 2"):
        check(session(*places, outcomes={0: tested, 1: lost}))
