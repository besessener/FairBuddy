"""Keeps workflows, scripts, ruleset and documentation in step with each other."""

import json
import os
import re
import shlex
import shutil
import subprocess
import tomllib
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).parents[2]
WORKFLOWS = {path.name: yaml.safe_load(path.read_text()) for path in (ROOT / ".github/workflows").glob("*.yml")}
DOCS = [*ROOT.glob("*.md"), *(ROOT / "docs").glob("*.md")]
ONLY_THROUGH_BUDDY = {"npm", "npx", "pulumi", "k6", "opengrep", "gitleaks", "codeql", "osv-scanner", "docker"}
README_LINES = 80


def run_blocks():
    for name, workflow in WORKFLOWS.items():
        for job in workflow["jobs"].values():
            for step in job.get("steps", []):
                if "run" in step:
                    yield name, step["run"]


def commands(script: str):
    """Yield the words of every simple command, without variable assignments in front."""
    # A backtick may stand in quotes in a workflow; the other operators end a command.
    lexer = shlex.shlex(script.replace("\\\n", " ").replace("\n", " ; "), posix=True, punctuation_chars="();<>|&{}")
    words: list[str] = []
    for token in [*lexer, ";"]:
        if set(token) <= set("();|&{}") or token in {"then", "do", "else", "if", "!"}:
            if words:
                yield words
            words = []
        elif words or not re.fullmatch(r"\w+=.*", token):
            words.append(token)


def bypasses_buddy(words: list[str]) -> bool:
    program = Path(words[0])
    return program.name in ONLY_THROUGH_BUDDY or words[:2] == ["uv", "run"] or "scripts" in program.parts


def test_workflows_only_use_buddy():
    offenders = [
        (name, " ".join(words)) for name, script in run_blocks() for words in commands(script) if bypasses_buddy(words)
    ]

    assert not offenders


@pytest.mark.parametrize(
    "script",
    [
        "npm ci",
        "cd frontend && npx playwright install",
        "CI=1 uv run pytest",
        "if true; then\n  pulumi up\nfi",
        './scripts/test/unit.sh "x"',
        '"$RUNNER_TEMP/gitleaks" git',
        "echo a | (k6 run x)",
    ],
)
def test_the_buddy_check_sees_direct_calls(script):
    assert any(bypasses_buddy(words) for words in commands(script))


def test_every_buddy_call_names_a_script_that_exists():
    files = [*DOCS, ROOT / "boot.sh", *ROOT.glob("scripts/*/*.sh"), *(ROOT / ".github/workflows").glob("*.yml")]
    calls = {
        (path.name, group, command)
        for path in files
        for group, command in re.findall(r"\./buddy\.sh ([a-z][\w-]*) ([a-z][\w-]*)", path.read_text())
    }

    assert calls
    assert {call for call in calls if not (ROOT / "scripts" / call[1] / f"{call[2]}.sh").is_file()} == set()


@pytest.mark.parametrize(
    "script",
    sorted(ROOT.glob("scripts/*/*.sh")),
    ids=lambda path: f"{path.parent.name}-{path.stem}",
)
def test_scripts_can_run_and_appear_in_the_help(script):
    lines = script.read_text().splitlines()

    assert os.access(script, os.X_OK)
    assert lines[0] == "#!/usr/bin/env bash"
    assert lines[1].startswith("# Description: ")
    assert "set -euo pipefail" in lines


def test_actions_are_pinned_by_hash():
    uses = [
        step["uses"]
        for workflow in WORKFLOWS.values()
        for job in workflow["jobs"].values()
        for step in job.get("steps", [])
        if "uses" in step
    ]

    assert [name for name in uses if not re.fullmatch(r"[\w./-]+@[0-9a-f]{40}", name)] == []


def job_names(jobs):
    for name, job in jobs.items():
        matrix = job.get("strategy", {}).get("matrix")
        if matrix:
            ((_, values),) = matrix.items()
            yield from (f"{name} ({value})" for value in values)
        else:
            yield name


def test_updates_that_merge_themselves_cannot_reach_the_lambda():
    packages = {package["name"]: package for package in tomllib.loads((ROOT / "uv.lock").read_text())["package"]}

    def needs(name: str) -> set[str]:
        found: set[str] = set()
        waiting = [name]
        while waiting:
            if (package := waiting.pop()) not in found:
                found.add(package)
                # An extra brings packages too: one of ours is what the Lambda for push messages needs.
                extras = packages[package].get("optional-dependencies", {}).values()
                for dependencies in (packages[package].get("dependencies", []), *extras):
                    waiting += [dependency["name"] for dependency in dependencies]
        return found

    updates = yaml.safe_load((ROOT / ".github/dependabot.yml").read_text())["updates"]
    [tools] = [update["groups"]["tools"]["patterns"] for update in updates if update["package-ecosystem"] == "uv"]
    in_the_lambda = needs("fairbuddy-api")

    assert "pydantic" in in_the_lambda
    assert "cryptography" in in_the_lambda
    assert {tool: needs(tool) & in_the_lambda for tool in tools if needs(tool) & in_the_lambda} == {}


def test_the_ruleset_requires_checks_that_exist_and_signatures():
    ruleset = json.loads((ROOT / ".github/rulesets/main.json").read_text())
    rules = {rule["type"]: rule.get("parameters") for rule in ruleset["rules"]}
    contexts = {check["context"] for check in rules["required_status_checks"]["required_status_checks"]}

    assert (ruleset["enforcement"], ruleset["bypass_actors"]) == ("active", [])
    assert ruleset["conditions"]["ref_name"]["include"] == ["~DEFAULT_BRANCH"]
    assert set(rules) == {
        "deletion",
        "non_fast_forward",
        "required_signatures",
        "pull_request",
        "required_status_checks",
    }
    assert rules["pull_request"]["allowed_merge_methods"] == ["squash"]
    # The others need AWS or main, so a pull request from a fork never has them.
    assert contexts == set(job_names(WORKFLOWS["ci.yml"]["jobs"])) - {
        "integration-tests",
        "tested",
        "pages-deploy",
        "go-live",
    }


def test_the_site_is_built_where_nobody_can_sign_in_to_aws():
    jobs = WORKFLOWS["go-live.yml"]["jobs"]
    may_sign_in = {name for name, job in jobs.items() if "id-token" in job.get("permissions", {})}
    runs_npm = {name for name, job in jobs.items() if any("frontend" in step.get("run", "") for step in job["steps"])}

    assert (may_sign_in, runs_npm) == ({"deploy", "publish"}, {"build"})


def test_nothing_runs_from_inside_the_site_when_it_is_published(tmp_path):
    """Whatever the packages of the build put there, uv must not take it for its project."""
    shutil.copytree(ROOT / "scripts/pulumi", tmp_path / "scripts/pulumi")
    site = tmp_path / "frontend/out"
    (site / "_next/static").mkdir(parents=True)
    for name in ("index.html", "404.html", "pyproject.toml"):
        (site / name).touch()
    tools = tmp_path / "tools"
    tools.mkdir()
    for name, script in {"uv": f'echo "$PWD $*" >> {tmp_path}/calls', "pulumi": "echo value"}.items():
        (tools / name).write_text(f"#!/bin/sh\n{script}\n")
        (tools / name).chmod(0o755)

    subprocess.run(  # noqa: S603
        [tmp_path / "scripts/pulumi/publish-site.sh", "built"],
        env={"PATH": f"{tools}:{os.environ['PATH']}", "STACK": "test"},
        check=True,
        capture_output=True,
    )

    calls = [line.split() for line in (tmp_path / "calls").read_text().splitlines()]
    copies = [words for words in calls if "sync" in words]
    assert {words[0] for words in calls} == {str(tmp_path)}
    assert copies
    assert all("--no-follow-symlinks" in words for words in copies)


def test_tools_that_update_themselves_stay_away_from_the_deployment():
    environment = WORKFLOWS["go-live.yml"]["env"]
    installs = [script for name, script in run_blocks() if name == "go-live.yml" and "uv sync" in script]
    groups = tomllib.loads((ROOT / "pyproject.toml").read_text())["dependency-groups"]
    deployed = {re.split(r"[<>=]", name)[0] for name in groups["deploy"]}
    updates = yaml.safe_load((ROOT / ".github/dependabot.yml").read_text())["updates"]
    [tools] = [update["groups"]["tools"]["patterns"] for update in updates if update["package-ecosystem"] == "uv"]

    assert (environment["UV_NO_DEFAULT_GROUPS"], environment["UV_NO_SYNC"]) == ("true", "true")
    assert installs
    assert all("uv sync --all-packages --group deploy" in script for script in installs)
    assert deployed == {"awscli"}
    assert deployed & set(tools) == set()


def test_only_what_passed_every_job_goes_live():
    jobs = WORKFLOWS["ci.yml"]["jobs"]
    after = {"tested", "pages-deploy", "go-live"}

    assert set(jobs["tested"]["needs"]) == set(jobs) - after
    assert "contains(needs.*.result, 'cancelled')" in jobs["tested"]["if"]
    for name in after - {"tested"}:
        assert jobs[name]["needs"] == ["tested"]
        assert "needs.tested.result == 'success'" in jobs[name]["if"]


def test_every_part_of_a_mutation_test_has_a_job():
    jobs = WORKFLOWS["ci.yml"]["jobs"]
    site = jobs["frontend-mutation"]["strategy"]["matrix"]["part"]
    domain, *api = jobs["mutation-testing"]["strategy"]["matrix"]["part"]

    assert site == list(range(1, len(site) + 1))
    assert domain == "domain"
    assert api == [f"api {part}/{len(api)}" for part in range(1, len(api) + 1)]


# Documentation


def anchors(text: str) -> set[str]:
    headings = re.findall(
        r"^#{1,6} (.+)$",
        re.sub(r"^```.*?^```", "", text, flags=re.MULTILINE | re.DOTALL),
        re.MULTILINE,
    )
    return {re.sub(r"[^\w\- ]", "", heading.lower()).strip().replace(" ", "-") for heading in headings}


@pytest.mark.parametrize("path", DOCS, ids=lambda path: path.name)
def test_links_lead_somewhere(path):
    text = re.sub(r"```.*?```|`[^`\n]*`", "", path.read_text(), flags=re.DOTALL)
    broken = []
    for link in re.findall(r"\]\(([^)\s]+)\)", text):
        if re.match(r"[a-z]+:", link):
            continue
        file, _, anchor = link.partition("#")
        target = (path.parent / file).resolve() if file else path
        if not target.exists() or (anchor and anchor not in anchors(target.read_text())):
            broken.append(link)

    assert broken == []


def test_every_page_is_in_the_index():
    index = (ROOT / "docs/README.md").read_text()

    assert [
        path.name for path in (ROOT / "docs").glob("*.md") if path.name != "README.md" and f"({path.name})" not in index
    ] == []


def test_the_readme_stays_short():
    assert len((ROOT / "README.md").read_text().splitlines()) < README_LINES


def test_every_setting_is_documented():
    settings = {
        name
        for path in (ROOT / "infrastructure").glob("*.py")
        for name in re.findall(r'config\.get\w*\("(\w+)"\)', path.read_text())
    }
    deployment = (ROOT / "docs/deployment.md").read_text()

    assert settings
    assert {name for name in settings if f"`{name}`" not in deployment} == set()
