"""Prepares a session of Cosmic Ray before `scripts/test/mutation.sh` runs it, and checks it afterwards."""

import ast
import sys
from functools import cache
from typing import TYPE_CHECKING

from cosmic_ray.work_db import WorkDB, use_db
from cosmic_ray.work_item import WorkerOutcome

if TYPE_CHECKING:
    from collections.abc import Iterator
    from pathlib import Path

    from cosmic_ray.work_item import MutationSpec, WorkItem

type Span = tuple[tuple[int, int], tuple[int, int]]


def _type_nodes(tree: ast.Module) -> Iterator[ast.expr | None]:
    for node in ast.walk(tree):
        match node:
            case ast.arg() | ast.AnnAssign():
                yield node.annotation
            case ast.FunctionDef() | ast.AsyncFunctionDef():
                yield node.returns
            case ast.TypeAlias():
                yield node.value


@cache
def type_spans(path: Path) -> list[Span]:
    """Return where the module writes types: annotations and aliases."""
    return [
        ((node.lineno, node.col_offset), (node.end_lineno or 0, node.end_col_offset or 0))
        for node in _type_nodes(ast.parse(path.read_text(encoding="utf-8")))
        if node
    ]


def is_union_of_types(mutation: MutationSpec) -> bool:
    """Say whether the mutant changes the `|` of a type. Python never evaluates it, so no test can notice."""
    return "BinaryOperator_BitOr_" in mutation.operator_name and any(
        start <= mutation.start_pos < end for start, end in type_spans(mutation.module_path)
    )


def _place(item: WorkItem) -> tuple[str, str, int]:
    (mutation,) = item.mutations
    return str(mutation.module_path), mutation.operator_name, mutation.occurrence


def select(session: str, part: str = "1/1") -> None:
    """Keep every n-th mutant that counts: "2/3" is the second of three parts.

    Skipped ones have to go, because `cr-rate` takes them for killed.
    """
    index, parts = map(int, part.split("/"))
    if not 1 <= index <= parts:
        msg = f"There is no part {part}."
        raise ValueError(msg)
    with use_db(session, WorkDB.Mode.open) as db:
        skipped = {job_id for job_id, _ in db.results}
        items = [
            item
            for item in sorted(db.work_items, key=_place)
            if item.job_id not in skipped and not any(map(is_union_of_types, item.mutations))
        ]
        db.clear()
        db.add_work_items(items[index - 1 :: parts])


def check(session: str) -> None:
    """Fail unless every mutant was really tested. `cr-rate` takes the others for killed, too."""
    with use_db(session, WorkDB.Mode.open) as db:
        tested = sum(result.worker_outcome is WorkerOutcome.NORMAL for _, result in db.results)
        total = db.num_work_items
    if not total or tested != total:
        sys.exit(f"Only {tested} of {total} mutants were tested.")


if __name__ == "__main__":
    {"select": select, "check": check}[sys.argv[1]](*sys.argv[2:])
